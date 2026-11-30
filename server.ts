import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';
import net from 'net';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type {
  AuditCategory,
  AuditEntry,
  AuditSeverity,
  ConfigGroup,
  HostConfigItem,
  HostRuntimeState,
  MachineConfigMap,
  ManagedTask,
  RestartPhase,
  SystemStateSnapshot,
} from './src/types.ts';

const execFileAsync = promisify(execFile);

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEGACY_CONFIG_PATH = path.join(DATA_DIR, 'config_maquinas.json');
const PAINEIS_TOTENS_CONFIG_PATH = path.join(DATA_DIR, 'config_paineis_totens.json');
const PEPS_CONFIG_PATH = path.join(DATA_DIR, 'config_peps.json');
const TASKS_PATH = path.join(DATA_DIR, 'tasks.json');
const AUDIT_JSON_PATH = path.join(DATA_DIR, 'audit_log.json');
const AUDIT_TEXT_LOG_PATH = path.join(DATA_DIR, 'historico_auditoria.log');
const SLA_PATH = path.join(DATA_DIR, 'sla_stats.json');

const DEFAULT_PAINEIS_TOTENS_CONFIG: MachineConfigMap = {
  versao: '6.0-PAINEIS-TOTENS',
  paineis: [
    { host: 'PAINEL-REC-01', desc: 'Recepção Central · Guichê Triagem', ip: '10.20.1.11', mode: 'sim' },
    { host: 'PAINEL-PS-01', desc: 'Pronto-Socorro Adulto · Sala Espera', ip: '10.20.1.12', mode: 'sim' },
    { host: 'PAINEL-PED-01', desc: 'Triagem Pediátrica · Bloco B', ip: '10.20.1.13', mode: 'sim' },
    { host: 'PAINEL-CC-01', desc: 'Centro Cirúrgico · Acompanhantes', ip: '10.20.1.14', mode: 'sim' },
    { host: 'PAINEL-FARM-01', desc: 'Farmácia Ambulatorial · Chamadas', ip: '10.20.1.15', mode: 'sim' },
    { host: 'PAINEL-IMG-01', desc: 'Centro de Diagnóstico por Imagem', ip: '10.20.1.16', mode: 'sim' },
  ],
  totens: [
    { host: 'TOTEM-ENT-01', desc: 'Portaria Principal · Auto-Atendimento', ip: '10.20.2.21', mode: 'sim' },
    { host: 'TOTEM-ENT-02', desc: 'Portaria Principal · Prioritário', ip: '10.20.2.22', mode: 'sim' },
    { host: 'TOTEM-PS-01', desc: 'Pronto-Socorro · Emissão Senha', ip: '10.20.2.23', mode: 'sim' },
    { host: 'TOTEM-LAB-01', desc: 'Laboratório · Coleta & Exames', ip: '10.20.2.24', mode: 'sim' },
    { host: 'TOTEM-AMB-01', desc: 'Ambulatório · Check-in Consultas', ip: '10.20.2.25', mode: 'sim' },
  ],
};

const DEFAULT_PEPS_CONFIG: MachineConfigMap = {
  versao: '6.0-PEPS',
  peps: [
    { host: 'PEPS-ENF-01', desc: 'Estação PEPS · Posto Enfermagem 1º Andar', ip: '10.20.3.31', mode: 'sim' },
    { host: 'PEPS-ENF-02', desc: 'Estação PEPS · Posto Enfermagem UTI', ip: '10.20.3.32', mode: 'sim' },
    { host: 'PEPS-MED-01', desc: 'Estação PEPS · Consultório Emergência 01', ip: '10.20.3.33', mode: 'sim' },
    { host: 'PEPS-TRI-01', desc: 'Estação PEPS · Classificação de Risco', ip: '10.20.3.34', mode: 'sim' },
    { host: 'LOCALHOST-SRV', desc: 'Servidor Central · Health Check Local', ip: '127.0.0.1', mode: 'real' },
  ],
};

const DEFAULT_TASKS: ManagedTask[] = [
  {
    id: 'task-icmp-paineis',
    name: 'Monitoramento ICMP — Painéis',
    category: 'painel',
    description: 'Varredura contínua de latência e disponibilidade dos painéis de chamada.',
    status: 'running',
    intervalSec: 30,
    lastRunAt: null,
    executions: 0,
    autoRestartEnabled: true,
    critical: true,
  },
  {
    id: 'task-icmp-totens',
    name: 'Monitoramento ICMP — Totens',
    category: 'totem',
    description: 'Verificação de conectividade e status dos totens de auto-atendimento.',
    status: 'running',
    intervalSec: 30,
    lastRunAt: null,
    executions: 0,
    autoRestartEnabled: true,
    critical: true,
  },
  {
    id: 'task-peps-sync',
    name: 'Sincronizador de Estações PEPS',
    category: 'peps',
    description: 'Validação de terminais clínicos PEPS e integridade do arquivo JSON.',
    status: 'running',
    intervalSec: 30,
    lastRunAt: null,
    executions: 0,
    autoRestartEnabled: true,
    critical: true,
  },
  {
    id: 'task-sla-collector',
    name: 'Coletor de Métricas SLA',
    category: 'monitoramento',
    description: 'Consolidação em tempo real dos índices de disponibilidade e CSV.',
    status: 'running',
    intervalSec: 60,
    lastRunAt: null,
    executions: 0,
    autoRestartEnabled: true,
    critical: false,
  },
  {
    id: 'task-audit-flush',
    name: 'Auditoria & Persistência de Logs',
    category: 'auditoria',
    description: 'Gravação síncrona de eventos operacionais e ciclos de reinício.',
    status: 'running',
    intervalSec: 15,
    lastRunAt: null,
    executions: 0,
    autoRestartEnabled: true,
    critical: true,
  },
  {
    id: 'task-vnc-watchdog',
    name: 'Watchdog Remoto VNC / Reset',
    category: 'manutencao',
    description: 'Prontidão para abertura de sessões UltraVNC e comandos de reboot remoto.',
    status: 'running',
    intervalSec: 45,
    lastRunAt: null,
    executions: 0,
    autoRestartEnabled: true,
    critical: false,
  },
];

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2), 'utf-8');
      return JSON.parse(JSON.stringify(fallback));
    }
    const raw = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
    return JSON.parse(raw) as T;
  } catch {
    return JSON.parse(JSON.stringify(fallback));
  }
}

function writeJsonSafe(filePath: string, data: unknown) {
  ensureDataDir();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function formatDateTimeBr(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

class CentralOperationsEngine {
  private appStartedAt = Date.now();
  private paineisTotensConfig: MachineConfigMap = {};
  private pepsConfig: MachineConfigMap = {};
  private hostStates = new Map<string, HostRuntimeState>();
  private tasks: ManagedTask[] = [];
  private auditLogs: AuditEntry[] = [];
  private slaStats: Record<string, { online: number; offline: number }> = {};

  private scanIntervalSec = 30;
  private nextScanInSec = 5;
  private totalScanCycles = 0;
  private isScanning = false;

  private autoRestartEnabled = true;
  private autoRestartIntervalSec = 10800; // 3 horas exatas (3 * 60 * 60)
  private nextRestartInSec = 10800;
  private lastRestartAt: number | null = null;
  private totalAutoRestarts = 0;
  private restartPhase: RestartPhase = 'idle';
  private restartPhaseDetail = 'Operação nominal · Aguardando próximo ciclo programado.';
  private restartCycleLock = false;
  private currentCycleId = 0;

  constructor() {
    ensureDataDir();
    this.migrateLegacyConfigIfNeeded();
    this.paineisTotensConfig = readJsonSafe<MachineConfigMap>(PAINEIS_TOTENS_CONFIG_PATH, DEFAULT_PAINEIS_TOTENS_CONFIG);
    this.pepsConfig = readJsonSafe<MachineConfigMap>(PEPS_CONFIG_PATH, DEFAULT_PEPS_CONFIG);
    this.tasks = readJsonSafe<ManagedTask[]>(TASKS_PATH, DEFAULT_TASKS);
    this.auditLogs = readJsonSafe<AuditEntry[]>(AUDIT_JSON_PATH, []);
    this.slaStats = readJsonSafe<Record<string, { online: number; offline: number }>>(SLA_PATH, {});

    // Garante que tarefas interrompidas durante um shutdown anterior voltem ativas ao subir
    this.tasks = this.tasks.map((t) => ({
      ...t,
      status: t.status === 'stopping' || t.status === 'restarting' || t.status === 'stopped' ? 'running' : t.status,
    }));
    writeJsonSafe(TASKS_PATH, this.tasks);

    this.syncHostStatesFromConfig();
    this.addAudit(
      'success',
      'system',
      'Sistema',
      'Painel Centralizado PEPS & Painéis inicializado com arquivos JSON separados (Painéis/Totens + PEPS). Ciclo de reinício automático: 3 horas.'
    );

    // Primeira varredura imediata
    void this.runScanCycle('Varredura inicial automática');

    // Loop de 1 segundo para contadores, tarefas e ciclo de 3h
    setInterval(() => {
      void this.tickSecond();
    }, 1000);
  }

  private migrateLegacyConfigIfNeeded() {
    if (
      fs.existsSync(LEGACY_CONFIG_PATH) &&
      (!fs.existsSync(PAINEIS_TOTENS_CONFIG_PATH) || !fs.existsSync(PEPS_CONFIG_PATH))
    ) {
      const legacy = readJsonSafe<MachineConfigMap>(LEGACY_CONFIG_PATH, {});
      const pt: MachineConfigMap = { versao: '6.0-PAINEIS-TOTENS' };
      const peps: MachineConfigMap = { versao: '6.0-PEPS' };

      for (const [key, val] of Object.entries(legacy)) {
        if (key.toLowerCase() === 'versao' || !Array.isArray(val)) continue;
        if (key.toLowerCase().includes('peps')) {
          peps[key] = val;
        } else {
          pt[key] = val;
        }
      }
      if (!fs.existsSync(PAINEIS_TOTENS_CONFIG_PATH)) {
        writeJsonSafe(PAINEIS_TOTENS_CONFIG_PATH, Object.keys(pt).length > 1 ? pt : DEFAULT_PAINEIS_TOTENS_CONFIG);
      }
      if (!fs.existsSync(PEPS_CONFIG_PATH)) {
        writeJsonSafe(PEPS_CONFIG_PATH, Object.keys(peps).length > 1 ? peps : DEFAULT_PEPS_CONFIG);
      }
    }
  }

  private extractSections(): Array<{ sectionName: string; sourceGroup: ConfigGroup; items: HostConfigItem[] }> {
    const result: Array<{ sectionName: string; sourceGroup: ConfigGroup; items: HostConfigItem[] }> = [];
    const usedNames = new Set<string>();

    for (const [key, val] of Object.entries(this.paineisTotensConfig)) {
      if (key.toLowerCase() !== 'versao' && Array.isArray(val)) {
        const cleanItems = val.filter((item) => item && typeof item.host === 'string' && item.host.trim().length > 0);
        result.push({ sectionName: key, sourceGroup: 'paineis_totens', items: cleanItems });
        usedNames.add(key);
      }
    }

    for (const [key, val] of Object.entries(this.pepsConfig)) {
      if (key.toLowerCase() !== 'versao' && Array.isArray(val)) {
        const cleanItems = val.filter((item) => item && typeof item.host === 'string' && item.host.trim().length > 0);
        const sectionName = usedNames.has(key) ? `peps_${key}` : key;
        result.push({ sectionName, sourceGroup: 'peps', items: cleanItems });
        usedNames.add(sectionName);
      }
    }

    return result;
  }

  private syncHostStatesFromConfig() {
    const sections = this.extractSections();
    const validKeys = new Set<string>();

    for (const { sectionName, sourceGroup, items } of sections) {
      for (const item of items) {
        const host = item.host.trim();
        const uid = `${sourceGroup}::${sectionName}::${host}`;
        validKeys.add(uid);
        const prev = this.hostStates.get(uid);
        const savedSla = this.slaStats[uid] || this.slaStats[host] || { online: 0, offline: 0 };

        if (prev) {
          prev.section = sectionName;
          prev.sourceGroup = sourceGroup;
          prev.desc = item.desc || '';
          prev.ip = item.ip;
          prev.mode = item.mode || 'sim';
        } else {
          this.hostStates.set(uid, {
            host,
            section: sectionName,
            sourceGroup,
            desc: item.desc || '',
            ip: item.ip,
            mode: item.mode || 'sim',
            active: true,
            failures: 0,
            state: 'pending',
            latencyMs: null,
            downSince: null,
            lastCheckedAt: null,
            onlineChecks: savedSla.online,
            offlineChecks: savedSla.offline,
            simulatedFault: false,
          });
        }
      }
    }

    for (const key of Array.from(this.hostStates.keys())) {
      if (!validKeys.has(key)) {
        this.hostStates.delete(key);
      }
    }
  }

  public addAudit(
    severity: AuditSeverity,
    category: AuditCategory,
    actor: string,
    message: string,
    target?: string,
    cycleId?: number
  ) {
    const now = Date.now();
    const formattedTime = formatDateTimeBr(now);
    const entry: AuditEntry = {
      id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: now,
      formattedTime,
      severity,
      category,
      actor,
      target,
      message,
      cycleId,
    };

    this.auditLogs.unshift(entry);
    if (this.auditLogs.length > 600) {
      this.auditLogs = this.auditLogs.slice(0, 600);
    }

    try {
      writeJsonSafe(AUDIT_JSON_PATH, this.auditLogs);
      const line = `[${formattedTime}] [${severity.toUpperCase()}] [${category.toUpperCase()}]${target ? ` [${target}]` : ''} (${actor}) ${message}\n`;
      fs.appendFileSync(AUDIT_TEXT_LOG_PATH, line, 'utf-8');
    } catch {
      // ignore disk write issues cleanly
    }
  }

  private async tickSecond() {
    if (this.restartCycleLock) {
      return;
    }

    // Atualiza contadores das tarefas ativas
    const now = Date.now();
    let tasksChanged = false;
    for (const task of this.tasks) {
      if (task.status === 'running') {
        const last = task.lastRunAt ?? 0;
        if (now - last >= task.intervalSec * 1000) {
          task.lastRunAt = now;
          task.executions += 1;
          tasksChanged = true;
        }
      }
    }
    if (tasksChanged) {
      writeJsonSafe(TASKS_PATH, this.tasks);
    }

    // Contagem regressiva de monitoramento
    if (this.nextScanInSec > 0) {
      this.nextScanInSec -= 1;
    }
    if (this.nextScanInSec <= 0 && !this.isScanning) {
      this.nextScanInSec = this.scanIntervalSec;
      void this.runScanCycle();
    }

    // Contagem regressiva do reinício automático (3h)
    if (this.autoRestartEnabled) {
      if (this.nextRestartInSec > 0) {
        this.nextRestartInSec -= 1;
      }
      if (this.nextRestartInSec <= 0) {
        void this.executeFullSystemRestart('Agendamento automático (ciclo de 3 horas)');
      }
    }
  }

  private async probeHost(hostState: HostRuntimeState): Promise<{ ok: boolean; latencyMs: number }> {
    if (hostState.mode === 'sim') {
      await new Promise((r) => setTimeout(r, 40 + Math.floor(Math.random() * 80)));
      if (hostState.simulatedFault) {
        return { ok: false, latencyMs: 0 };
      }
      const baseLatency = hostState.section.includes('painel')
        ? 4
        : hostState.section.includes('totem')
          ? 7
          : 5;
      return { ok: true, latencyMs: baseLatency + Math.floor(Math.random() * 14) };
    }

    // Real probe: try ping first, fallback to TCP 3000/80/443 if ping isn't permitted
    const target = (hostState.ip && hostState.ip.trim()) || hostState.host;
    const started = Date.now();
    try {
      const isWin = process.platform === 'win32';
      const args = isWin ? ['-n', '1', '-w', '800', target] : ['-c', '1', '-W', '1', target];
      const { stdout } = await execFileAsync('ping', args, { timeout: 1500 });
      const match = stdout.match(/time[=< ](\d+(?:\.\d+)?)\s*ms|tempo[=< ](\d+(?:\.\d+)?)\s*ms/i);
      const ms = match ? Math.max(1, Math.round(Number(match[1] || match[2]))) : Math.max(1, Date.now() - started);
      return { ok: true, latencyMs: ms };
    } catch {
      // Fallback TCP probe on localhost or web port
      const tcpOk = await new Promise<boolean>((resolve) => {
        const port = target === '127.0.0.1' || target === 'localhost' ? PORT : 80;
        const socket = net.createConnection({ host: target, port, timeout: 900 });
        socket.on('connect', () => {
          socket.destroy();
          resolve(true);
        });
        socket.on('timeout', () => {
          socket.destroy();
          resolve(false);
        });
        socket.on('error', () => {
          socket.destroy();
          resolve(false);
        });
      });
      return { ok: tcpOk, latencyMs: tcpOk ? Math.max(1, Date.now() - started) : 0 };
    }
  }

  public async runScanCycle(reason = 'Varredura periódica') {
    if (this.isScanning || this.restartCycleLock) return;
    this.isScanning = true;

    try {
      const activeHosts = Array.from(this.hostStates.values()).filter((h) => h.active);
      await Promise.all(
        activeHosts.map(async (h) => {
          const result = await this.probeHost(h);
          h.lastCheckedAt = Date.now();

          if (result.ok) {
            if (h.failures > 0) {
              this.addAudit('success', 'monitoring', 'Monitor', `Host recuperado e online (${result.latencyMs}ms).`, h.host);
            }
            h.failures = 0;
            h.downSince = null;
            h.state = 'online';
            h.latencyMs = result.latencyMs;
            h.onlineChecks += 1;
          } else {
            h.failures += 1;
            h.latencyMs = null;
            if (!h.downSince) h.downSince = Date.now();
            h.offlineChecks += 1;

            if (h.failures >= 10) {
              h.active = false;
              h.state = 'offline';
              this.addAudit(
                'critical',
                'monitoring',
                'Monitor',
                `ALERTA CRÍTICO: ${h.host} atingiu 10 falhas consecutivas e foi pausado automaticamente.`,
                h.host
              );
            } else {
              h.state = 'alert';
              if (h.failures === 1) {
                this.addAudit('warning', 'monitoring', 'Monitor', `Falha inicial detectada (1/10) em ${h.host}.`, h.host);
              }
            }
          }

          const uid = `${h.sourceGroup || 'paineis_totens'}::${h.section}::${h.host}`;
          this.slaStats[uid] = {
            online: h.onlineChecks,
            offline: h.offlineChecks,
          };
        })
      );

      this.totalScanCycles += 1;
      this.nextScanInSec = this.scanIntervalSec;
      writeJsonSafe(SLA_PATH, this.slaStats);

      if (reason !== 'Varredura periódica') {
        this.addAudit('info', 'monitoring', 'Operador', `${reason} concluída (${activeHosts.length} hosts verificados).`);
      }
    } finally {
      this.isScanning = false;
    }
  }

  public async executeFullSystemRestart(triggerReason: string) {
    if (this.restartCycleLock) return;
    this.restartCycleLock = true;
    this.currentCycleId += 1;
    const cycleId = this.currentCycleId;
    const startedAt = Date.now();

    try {
      // Fase 1: Parando todos os serviços
      this.restartPhase = 'stopping_services';
      this.restartPhaseDetail = `Ciclo #${cycleId}: Parando todos os serviços ativos para reinício controlado...`;
      this.addAudit(
        'warning',
        'auto_restart',
        'Agendador 3h',
        `Ciclo #${cycleId} iniciado (${triggerReason}). Iniciando parada controlada de todos os serviços.`,
        undefined,
        cycleId
      );

      const previouslyRunningIds = new Set<string>();
      for (const task of this.tasks) {
        if (task.status === 'running') {
          previouslyRunningIds.add(task.id);
          task.status = 'stopping';
        }
      }
      writeJsonSafe(TASKS_PATH, this.tasks);
      await new Promise((r) => setTimeout(r, 900));

      for (const task of this.tasks) {
        if (task.status === 'stopping') {
          task.status = 'stopped';
          this.addAudit(
            'info',
            'task_service',
            'Agendador 3h',
            `Serviço "${task.name}" interrompido com segurança.`,
            task.id,
            cycleId
          );
        }
      }
      writeJsonSafe(TASKS_PATH, this.tasks);

      // Fase 2: Drenagem & Persistência
      this.restartPhase = 'draining';
      this.restartPhaseDetail = `Ciclo #${cycleId}: Todos os serviços parados. Gravando auditoria e limpando filas...`;
      writeJsonSafe(SLA_PATH, this.slaStats);
      writeJsonSafe(PAINEIS_TOTENS_CONFIG_PATH, this.paineisTotensConfig);
      writeJsonSafe(PEPS_CONFIG_PATH, this.pepsConfig);
      await new Promise((r) => setTimeout(r, 1400));

      // Fase 3: Reiniciando todos os serviços logo em seguida
      this.restartPhase = 'restarting_services';
      this.restartPhaseDetail = `Ciclo #${cycleId}: Reiniciando todos os serviços e retomando monitoramento...`;

      let restartedCount = 0;
      for (const task of this.tasks) {
        if (previouslyRunningIds.has(task.id) || task.autoRestartEnabled) {
          task.status = 'restarting';
        }
      }
      writeJsonSafe(TASKS_PATH, this.tasks);
      await new Promise((r) => setTimeout(r, 900));

      for (const task of this.tasks) {
        if (task.status === 'restarting') {
          task.status = 'running';
          task.lastRunAt = Date.now();
          restartedCount += 1;
        }
      }
      writeJsonSafe(TASKS_PATH, this.tasks);

      // Reativa hosts que estavam offline por timeout automático (mantém pausados manualmente se quiser, ou revalida)
      for (const hostState of this.hostStates.values()) {
        if (hostState.state === 'offline' && !hostState.active) {
          hostState.active = true;
          hostState.failures = 0;
          hostState.downSince = null;
          hostState.state = 'pending';
        }
      }

      // Fase 4: Conclusão & Auditoria Automática
      this.lastRestartAt = Date.now();
      this.totalAutoRestarts += 1;
      this.nextRestartInSec = this.autoRestartIntervalSec;
      const elapsedMs = Date.now() - startedAt;

      this.restartPhase = 'completed';
      this.restartPhaseDetail = `Ciclo #${cycleId} concluído em ${(elapsedMs / 1000).toFixed(1)}s. ${restartedCount} serviços ativos.`;

      this.addAudit(
        'success',
        'auto_restart',
        'Agendador 3h',
        `Ciclo #${cycleId} concluído com sucesso em ${elapsedMs}ms. ${previouslyRunningIds.size} serviços parados e ${restartedCount} reiniciados. Auditoria automática registrada.`,
        undefined,
        cycleId
      );

      // Libera lock e executa nova varredura imediata
      this.restartCycleLock = false;
      void this.runScanCycle(`Varredura pós-reinício (Ciclo #${cycleId})`);

      setTimeout(() => {
        if (!this.restartCycleLock) {
          this.restartPhase = 'idle';
          this.restartPhaseDetail = 'Operação nominal · Aguardando próximo ciclo programado.';
        }
      }, 4000);
    } finally {
      this.restartCycleLock = false;
    }
  }

  private findHostState(host: string, section?: string): HostRuntimeState | undefined {
    for (const item of this.hostStates.values()) {
      if (item.host === host && (!section || item.section === section)) {
        return item;
      }
    }
    return undefined;
  }

  public pauseHost(host: string, section?: string) {
    const item = this.findHostState(host, section);
    if (!item) return false;
    item.active = false;
    item.failures = 0;
    item.downSince = null;
    item.state = 'paused';
    item.latencyMs = null;
    this.addAudit('warning', 'host_action', 'Operador', `Monitoramento pausado manualmente (Z) para ${host} (${item.section}).`, host);
    return true;
  }

  public activateHost(host: string, section?: string) {
    const item = this.findHostState(host, section);
    if (!item) return false;
    item.active = true;
    item.failures = 0;
    item.downSince = null;
    item.state = 'pending';
    this.addAudit('success', 'host_action', 'Operador', `Monitoramento reativado (A) para ${host} (${item.section}).`, host);
    void this.runScanCycle(`Reativação de ${host}`);
    return true;
  }

  public toggleSimulatedFault(host: string, section?: string) {
    const item = this.findHostState(host, section);
    if (!item) return null;
    item.simulatedFault = !item.simulatedFault;
    if (item.simulatedFault) {
      item.mode = 'sim';
      item.active = true;
      this.addAudit('warning', 'host_action', 'Operador', `Simulação de falha ativada para testes em ${host}.`, host);
    } else {
      item.active = true;
      item.failures = 0;
      item.downSince = null;
      item.state = 'pending';
      this.addAudit('info', 'host_action', 'Operador', `Simulação de falha removida em ${host}.`, host);
    }
    void this.runScanCycle(`Teste de falha (${host})`);
    return item.simulatedFault;
  }

  public resetHost(host: string, section?: string) {
    const item = this.findHostState(host, section);
    if (!item) return false;
    item.simulatedFault = false;
    item.active = true;
    item.failures = 0;
    item.downSince = null;
    item.state = 'pending';
    this.addAudit('warning', 'host_action', 'Operador', `RESET (R): Comando de reinicialização remota enviado para \\\\${host} (${item.section}).`, host);
    void this.runScanCycle(`Pós-reset de ${host}`);
    return true;
  }

  public logVnc(host: string, section?: string) {
    const item = this.findHostState(host, section);
    if (!item) return null;
    this.addAudit('info', 'host_action', 'Operador', `VNC (V): Sessão de suporte remoto solicitada para ${host} (${item.ip || host}).`, host);
    return { host: item.host, target: item.ip || item.host };
  }

  public resetGroup(section: string) {
    const list = Array.from(this.hostStates.values()).filter((h) => h.section === section);
    for (const h of list) {
      h.simulatedFault = false;
      h.active = true;
      h.failures = 0;
      h.downSince = null;
      h.state = 'pending';
    }
    this.addAudit('warning', 'host_action', 'Operador', `RESET EM GRUPO: Comando enviado para ${list.length} dispositivos da seção "${section.toUpperCase()}".`, section);
    void this.runScanCycle(`Reset grupo ${section}`);
    return list.length;
  }

  public resetAll() {
    const list = Array.from(this.hostStates.values());
    for (const h of list) {
      h.simulatedFault = false;
      h.active = true;
      h.failures = 0;
      h.downSince = null;
      h.state = 'pending';
    }
    this.addAudit('critical', 'host_action', 'Operador', `RESET GERAL (TUDO): Reinicialização remota disparada para todos os ${list.length} dispositivos.`);
    void this.runScanCycle('Reset Geral');
    return list.length;
  }

  private resolveGroupForSection(section: string): ConfigGroup {
    const matched = this.extractSections().find((s) => s.sectionName === section);
    if (matched) return matched.sourceGroup;
    return section.toLowerCase().includes('peps') ? 'peps' : 'paineis_totens';
  }

  public addHost(section: string, item: HostConfigItem, explicitGroup?: ConfigGroup) {
    const sec = section.trim().toLowerCase();
    const hostName = item.host.trim().toUpperCase();
    if (!sec || !hostName) return false;

    const group = explicitGroup ?? this.resolveGroupForSection(sec);
    const targetConfig = group === 'peps' ? this.pepsConfig : this.paineisTotensConfig;
    const targetPath = group === 'peps' ? PEPS_CONFIG_PATH : PAINEIS_TOTENS_CONFIG_PATH;
    const configKey = group === 'peps' && sec.startsWith('peps_') && !targetConfig[sec] ? sec.slice(5) : sec;

    if (!Array.isArray(targetConfig[configKey])) {
      targetConfig[configKey] = [];
    }
    const arr = targetConfig[configKey] as HostConfigItem[];
    if (arr.some((x) => x.host.trim().toUpperCase() === hostName)) {
      return false;
    }

    arr.push({
      host: hostName,
      desc: item.desc.trim() || 'Dispositivo Hospitalar',
      ip: item.ip?.trim() || undefined,
      mode: item.mode || 'sim',
    });

    writeJsonSafe(targetPath, targetConfig);
    this.syncHostStatesFromConfig();
    this.addAudit('success', 'config', 'Operador', `Dispositivo "${hostName}" adicionado à seção "${sec.toUpperCase()}" (${group === 'peps' ? 'PEPS' : 'Painéis/Totens'}).`, hostName);
    void this.runScanCycle(`Novo host ${hostName}`);
    return true;
  }

  public removeHost(section: string, host: string) {
    const group = this.resolveGroupForSection(section);
    const targetConfig = group === 'peps' ? this.pepsConfig : this.paineisTotensConfig;
    const targetPath = group === 'peps' ? PEPS_CONFIG_PATH : PAINEIS_TOTENS_CONFIG_PATH;
    const configKey = group === 'peps' && section.startsWith('peps_') && !targetConfig[section] ? section.slice(5) : section;

    const arr = targetConfig[configKey];
    if (!Array.isArray(arr)) return false;
    const before = arr.length;
    targetConfig[configKey] = arr.filter((item) => item.host.trim() !== host);
    if ((targetConfig[configKey] as HostConfigItem[]).length === before) return false;

    writeJsonSafe(targetPath, targetConfig);
    this.syncHostStatesFromConfig();
    this.addAudit('warning', 'config', 'Operador', `REMOVIDO (X): Host "${host}" removido da seção "${section.toUpperCase()}" no JSON.`, host);
    return true;
  }

  public batchRemoveHosts(items: Array<{ section: string; host: string }>) {
    let removed = 0;
    let changedPt = false;
    let changedPeps = false;

    for (const { section, host } of items) {
      const group = this.resolveGroupForSection(section);
      const targetConfig = group === 'peps' ? this.pepsConfig : this.paineisTotensConfig;
      const configKey = group === 'peps' && section.startsWith('peps_') && !targetConfig[section] ? section.slice(5) : section;
      const arr = targetConfig[configKey];
      if (!Array.isArray(arr)) continue;
      const before = arr.length;
      targetConfig[configKey] = arr.filter((i) => i.host.trim() !== host);
      if ((targetConfig[configKey] as HostConfigItem[]).length < before) {
        removed += 1;
        if (group === 'peps') changedPeps = true;
        else changedPt = true;
        this.addAudit('warning', 'config', 'Operador', `REMOÇÃO EM LOTE: Host "${host}" removido de "${section.toUpperCase()}".`, host);
      }
    }
    if (changedPt) writeJsonSafe(PAINEIS_TOTENS_CONFIG_PATH, this.paineisTotensConfig);
    if (changedPeps) writeJsonSafe(PEPS_CONFIG_PATH, this.pepsConfig);
    if (removed > 0) {
      this.syncHostStatesFromConfig();
    }
    return removed;
  }

  public getConfigByGroup(group: ConfigGroup): MachineConfigMap {
    return group === 'peps' ? this.pepsConfig : this.paineisTotensConfig;
  }

  public updateConfigByGroup(group: ConfigGroup, payload: MachineConfigMap | HostConfigItem[]) {
    let normalized: MachineConfigMap;
    if (Array.isArray(payload)) {
      normalized = group === 'peps' ? { peps: payload } : { paineis: payload };
    } else {
      normalized = payload;
    }

    if (group === 'peps') {
      this.pepsConfig = normalized;
      writeJsonSafe(PEPS_CONFIG_PATH, this.pepsConfig);
      this.addAudit('info', 'config', 'Operador', 'JSON de PEPS (config_peps.json) importado e recarregado com sucesso.');
    } else {
      this.paineisTotensConfig = normalized;
      writeJsonSafe(PAINEIS_TOTENS_CONFIG_PATH, this.paineisTotensConfig);
      this.addAudit('info', 'config', 'Operador', 'JSON de Painéis & Totens (config_paineis_totens.json) importado e recarregado com sucesso.');
    }

    this.syncHostStatesFromConfig();
    void this.runScanCycle(`Importação JSON (${group === 'peps' ? 'PEPS' : 'Painéis & Totens'})`);
  }

  public toggleTask(taskId: string) {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task) return null;
    if (task.status === 'running') {
      task.status = 'paused';
      this.addAudit('warning', 'task_service', 'Operador', `Serviço "${task.name}" pausado manualmente.`, task.id);
    } else {
      task.status = 'running';
      task.lastRunAt = Date.now();
      this.addAudit('success', 'task_service', 'Operador', `Serviço "${task.name}" iniciado/reativado.`, task.id);
    }
    writeJsonSafe(TASKS_PATH, this.tasks);
    return task;
  }

  public restartSingleTask(taskId: string) {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task) return null;
    task.status = 'running';
    task.lastRunAt = Date.now();
    task.executions += 1;
    writeJsonSafe(TASKS_PATH, this.tasks);
    this.addAudit('info', 'task_service', 'Operador', `Serviço "${task.name}" reiniciado individualmente.`, task.id);
    return task;
  }

  public createTask(payload: Pick<ManagedTask, 'name' | 'category' | 'description' | 'intervalSec' | 'autoRestartEnabled' | 'critical'>) {
    const newTask: ManagedTask = {
      id: `task-${Date.now().toString(36)}`,
      name: payload.name.trim(),
      category: payload.category,
      description: payload.description.trim() || 'Tarefa operacional personalizada.',
      status: 'running',
      intervalSec: Math.max(5, Number(payload.intervalSec) || 30),
      lastRunAt: Date.now(),
      executions: 1,
      autoRestartEnabled: payload.autoRestartEnabled ?? true,
      critical: payload.critical ?? false,
    };
    this.tasks.push(newTask);
    writeJsonSafe(TASKS_PATH, this.tasks);
    this.addAudit('success', 'task_service', 'Operador', `Nova tarefa centralizada criada: "${newTask.name}".`, newTask.id);
    return newTask;
  }

  public deleteTask(taskId: string) {
    const target = this.tasks.find((t) => t.id === taskId);
    if (!target) return false;
    this.tasks = this.tasks.filter((t) => t.id !== taskId);
    writeJsonSafe(TASKS_PATH, this.tasks);
    this.addAudit('warning', 'task_service', 'Operador', `Tarefa "${target.name}" removida do gerenciador.`, taskId);
    return true;
  }

  public updateSettings(settings: {
    scanIntervalSec?: number;
    autoRestartEnabled?: boolean;
    autoRestartIntervalSec?: number;
  }) {
    if (typeof settings.scanIntervalSec === 'number' && settings.scanIntervalSec >= 5) {
      this.scanIntervalSec = settings.scanIntervalSec;
      this.nextScanInSec = Math.min(this.nextScanInSec, this.scanIntervalSec);
    }
    if (typeof settings.autoRestartEnabled === 'boolean') {
      this.autoRestartEnabled = settings.autoRestartEnabled;
    }
    if (typeof settings.autoRestartIntervalSec === 'number' && settings.autoRestartIntervalSec >= 60) {
      this.autoRestartIntervalSec = settings.autoRestartIntervalSec;
      this.nextRestartInSec = this.autoRestartIntervalSec;
    }
    this.addAudit(
      'info',
      'system',
      'Operador',
      `Parâmetros atualizados: Varredura=${this.scanIntervalSec}s, Auto-Reinício=${this.autoRestartEnabled ? `${this.autoRestartIntervalSec}s` : 'Desativado'}.`
    );
  }

  public getSlaCsv(): { filename: string; content: string } {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
    const rows = ['Host;Secao;Descricao;Online;Offline;% Disponibilidade'];

    for (const h of this.hostStates.values()) {
      const total = h.onlineChecks + h.offlineChecks;
      const pct = total > 0 ? ((h.onlineChecks / total) * 100).toFixed(2) : '100.00';
      const safeDesc = h.desc.replace(/;/g, ',');
      rows.push(`${h.host};${h.section.toUpperCase()};${safeDesc};${h.onlineChecks};${h.offlineChecks};${pct}%`);
    }

    this.addAudit('info', 'config', 'Operador', `Relatório SLA gerado (${rows.length - 1} hosts).`);
    return {
      filename: `Relatorio_SLA_${stamp}.csv`,
      content: '\uFEFF' + rows.join('\n'),
    };
  }

  public getAuditLogText(): string {
    if (fs.existsSync(AUDIT_TEXT_LOG_PATH)) {
      return fs.readFileSync(AUDIT_TEXT_LOG_PATH, 'utf-8');
    }
    return this.auditLogs
      .slice()
      .reverse()
      .map((e) => `[${e.formattedTime}] [${e.severity.toUpperCase()}] (${e.actor}) ${e.message}`)
      .join('\n');
  }

  public getSnapshot(): SystemStateSnapshot {
    const sections: Record<string, HostRuntimeState[]> = {};
    for (const { sectionName } of this.extractSections()) {
      sections[sectionName] = [];
    }

    for (const host of this.hostStates.values()) {
      if (!sections[host.section]) sections[host.section] = [];
      sections[host.section].push({ ...host });
    }

    // Ordenação fiel ao PEPSv5 + Panelv4:
    // 0: Alerta (1..9 falhas e ativo) -> Topo
    // 1: Online ou Aguardando -> Meio
    // 2: Offline (10+) ou Pausado -> Fundo
    for (const key of Object.keys(sections)) {
      sections[key].sort((a, b) => {
        const rank = (x: HostRuntimeState) => {
          if (x.failures > 0 && x.failures < 10 && x.active) return 0;
          if (x.active && x.failures === 0) return 1;
          return 2;
        };
        const ra = rank(a);
        const rb = rank(b);
        if (ra !== rb) return ra - rb;
        return a.host.localeCompare(b.host);
      });
    }

    const allHosts = Array.from(this.hostStates.values());
    const onlineHosts = allHosts.filter((h) => h.active && h.failures === 0 && h.state === 'online').length;
    const alertHosts = allHosts.filter((h) => h.active && h.failures > 0 && h.failures < 10).length;
    const offlineHosts = allHosts.filter((h) => h.state === 'offline').length;
    const pausedHosts = allHosts.filter((h) => h.state === 'paused').length;

    const latencies = allHosts.map((h) => h.latencyMs).filter((l): l is number => typeof l === 'number' && l > 0);
    const avgLatencyMs = latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;

    const totalChecks = allHosts.reduce((acc, h) => acc + h.onlineChecks + h.offlineChecks, 0);
    const totalOnlineChecks = allHosts.reduce((acc, h) => acc + h.onlineChecks, 0);
    const overallSlaPct = totalChecks > 0 ? Number(((totalOnlineChecks / totalChecks) * 100).toFixed(2)) : 100;

    const runningTasks = this.tasks.filter((t) => t.status === 'running').length;

    return {
      appStartedAt: this.appStartedAt,
      scanIntervalSec: this.scanIntervalSec,
      nextScanInSec: this.nextScanInSec,
      totalScanCycles: this.totalScanCycles,
      autoRestartEnabled: this.autoRestartEnabled,
      autoRestartIntervalSec: this.autoRestartIntervalSec,
      nextRestartInSec: this.nextRestartInSec,
      lastRestartAt: this.lastRestartAt,
      totalAutoRestarts: this.totalAutoRestarts,
      restartPhase: this.restartPhase,
      restartPhaseDetail: this.restartPhaseDetail,
      sections,
      tasks: this.tasks.map((t) => ({ ...t })),
      auditLogs: this.auditLogs.slice(0, 150),
      summary: {
        totalHosts: allHosts.length,
        onlineHosts,
        alertHosts,
        offlineHosts,
        pausedHosts,
        runningTasks,
        totalTasks: this.tasks.length,
        avgLatencyMs,
        overallSlaPct,
      },
    };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const engine = new CentralOperationsEngine();

  app.get('/api/state', (_req, res) => {
    res.json(engine.getSnapshot());
  });

  app.post('/api/scan', async (_req, res) => {
    await engine.runScanCycle('Varredura manual solicitada');
    res.json(engine.getSnapshot());
  });

  app.post('/api/hosts/:host/pause', (req, res) => {
    const section = typeof req.query.section === 'string' ? req.query.section : undefined;
    const ok = engine.pauseHost(decodeURIComponent(req.params.host), section);
    if (!ok) return res.status(404).json({ error: 'Host não encontrado' });
    res.json(engine.getSnapshot());
  });

  app.post('/api/hosts/:host/activate', (req, res) => {
    const section = typeof req.query.section === 'string' ? req.query.section : undefined;
    const ok = engine.activateHost(decodeURIComponent(req.params.host), section);
    if (!ok) return res.status(404).json({ error: 'Host não encontrado' });
    res.json(engine.getSnapshot());
  });

  app.post('/api/hosts/:host/reset', (req, res) => {
    const section = typeof req.query.section === 'string' ? req.query.section : undefined;
    const ok = engine.resetHost(decodeURIComponent(req.params.host), section);
    if (!ok) return res.status(404).json({ error: 'Host não encontrado' });
    res.json(engine.getSnapshot());
  });

  app.post('/api/hosts/:host/vnc', (req, res) => {
    const section = typeof req.query.section === 'string' ? req.query.section : undefined;
    const result = engine.logVnc(decodeURIComponent(req.params.host), section);
    if (!result) return res.status(404).json({ error: 'Host não encontrado' });
    res.json({ ...result, snapshot: engine.getSnapshot() });
  });

  app.post('/api/hosts/:host/fault', (req, res) => {
    const section = typeof req.query.section === 'string' ? req.query.section : undefined;
    const fault = engine.toggleSimulatedFault(decodeURIComponent(req.params.host), section);
    if (fault === null) return res.status(404).json({ error: 'Host não encontrado' });
    res.json({ simulatedFault: fault, snapshot: engine.getSnapshot() });
  });

  app.post('/api/hosts', (req, res) => {
    const { section, host, desc, ip, mode } = req.body as {
      section?: string;
      host?: string;
      desc?: string;
      ip?: string;
      mode?: 'sim' | 'real';
    };
    if (!section || !host) {
      return res.status(400).json({ error: 'Seção e Host são obrigatórios.' });
    }
    const ok = engine.addHost(section, { host, desc: desc || '', ip, mode });
    if (!ok) {
      return res.status(409).json({ error: 'Host já existe nesta seção ou dados inválidos.' });
    }
    res.json(engine.getSnapshot());
  });

  app.delete('/api/hosts/:section/:host', (req, res) => {
    const ok = engine.removeHost(
      decodeURIComponent(req.params.section),
      decodeURIComponent(req.params.host)
    );
    if (!ok) return res.status(404).json({ error: 'Host não encontrado.' });
    res.json(engine.getSnapshot());
  });

  app.post('/api/hosts/batch-remove', (req, res) => {
    const { items } = req.body as { items?: Array<{ section: string; host: string }> };
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Nenhum item selecionado.' });
    }
    const removed = engine.batchRemoveHosts(items);
    res.json({ removed, snapshot: engine.getSnapshot() });
  });

  app.post('/api/reset-group', (req, res) => {
    const { section } = req.body as { section?: string };
    if (!section) return res.status(400).json({ error: 'Seção obrigatória.' });
    engine.resetGroup(section);
    res.json(engine.getSnapshot());
  });

  app.post('/api/reset-all', (_req, res) => {
    engine.resetAll();
    res.json(engine.getSnapshot());
  });

  app.get('/api/config/paineis-totens', (_req, res) => {
    res.json(engine.getConfigByGroup('paineis_totens'));
  });

  app.put('/api/config/paineis-totens', (req, res) => {
    const payload = req.body;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ error: 'JSON inválido para Painéis & Totens.' });
    }
    engine.updateConfigByGroup('paineis_totens', payload as MachineConfigMap | HostConfigItem[]);
    res.json(engine.getSnapshot());
  });

  app.get('/api/config/peps', (_req, res) => {
    res.json(engine.getConfigByGroup('peps'));
  });

  app.put('/api/config/peps', (req, res) => {
    const payload = req.body;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ error: 'JSON inválido para PEPS.' });
    }
    engine.updateConfigByGroup('peps', payload as MachineConfigMap | HostConfigItem[]);
    res.json(engine.getSnapshot());
  });

  app.post('/api/tasks/:id/toggle', (req, res) => {
    const task = engine.toggleTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Tarefa não encontrada.' });
    res.json(engine.getSnapshot());
  });

  app.post('/api/tasks/:id/restart', (req, res) => {
    const task = engine.restartSingleTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Tarefa não encontrada.' });
    res.json(engine.getSnapshot());
  });

  app.post('/api/tasks', (req, res) => {
    const { name, category, description, intervalSec, autoRestartEnabled, critical } = req.body;
    if (!name || typeof name !== 'string') {
      return res.status(400).json({ error: 'Nome da tarefa é obrigatório.' });
    }
    engine.createTask({
      name,
      category: category || 'manutencao',
      description: description || '',
      intervalSec: Number(intervalSec) || 30,
      autoRestartEnabled: autoRestartEnabled !== false,
      critical: Boolean(critical),
    });
    res.json(engine.getSnapshot());
  });

  app.delete('/api/tasks/:id', (req, res) => {
    const ok = engine.deleteTask(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Tarefa não encontrada.' });
    res.json(engine.getSnapshot());
  });

  app.post('/api/system/restart', (req, res) => {
    const reason = (req.body?.reason as string) || 'Reinício manual completo solicitado pelo operador';
    void engine.executeFullSystemRestart(reason);
    res.json({ ok: true, snapshot: engine.getSnapshot() });
  });

  app.put('/api/system/settings', (req, res) => {
    engine.updateSettings(req.body || {});
    res.json(engine.getSnapshot());
  });

  app.get('/api/sla/csv', (_req, res) => {
    const { filename, content } = engine.getSlaCsv();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(content);
  });

  app.get('/api/audit/download', (_req, res) => {
    const text = engine.getAuditLogText();
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="historico_auditoria.log"');
    res.send(text);
  });

  app.get('/api/export-python', (_req, res) => {
    const pyPath = path.resolve(process.cwd(), 'Central_PEPS_Panel_Unificado.py');
    if (!fs.existsSync(pyPath)) {
      return res.status(404).json({ error: 'Arquivo Central_PEPS_Panel_Unificado.py não encontrado.' });
    }
    res.setHeader('Content-Type', 'text/x-python; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Central_PEPS_Panel_Unificado.py"');
    res.sendFile(pyPath);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Central PEPS & Painéis NOC listening on http://localhost:${PORT}`);
  });
}

void startServer();
