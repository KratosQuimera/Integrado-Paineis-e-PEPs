export type HostMode = 'sim' | 'real';

export type ConfigGroup = 'paineis_totens' | 'peps';

export type HostHealthState = 'online' | 'alert' | 'offline' | 'paused' | 'pending';

export interface HostConfigItem {
  host: string;
  desc: string;
  ip?: string;
  mode?: HostMode;
}

export interface MachineConfigMap {
  versao?: string;
  [section: string]: HostConfigItem[] | string | undefined;
}

export interface HostRuntimeState {
  host: string;
  section: string;
  sourceGroup?: ConfigGroup;
  desc: string;
  ip?: string;
  mode: HostMode;
  active: boolean;
  failures: number;
  state: HostHealthState;
  latencyMs: number | null;
  downSince: number | null;
  lastCheckedAt: number | null;
  onlineChecks: number;
  offlineChecks: number;
  simulatedFault: boolean;
}

export type ServiceStatus = 'running' | 'stopping' | 'stopped' | 'restarting' | 'paused';

export interface ManagedTask {
  id: string;
  name: string;
  category: 'monitoramento' | 'painel' | 'totem' | 'peps' | 'auditoria' | 'manutencao';
  description: string;
  status: ServiceStatus;
  intervalSec: number;
  lastRunAt: number | null;
  executions: number;
  autoRestartEnabled: boolean;
  critical: boolean;
}

export type AuditSeverity = 'info' | 'warning' | 'critical' | 'success';

export type AuditCategory =
  | 'system'
  | 'auto_restart'
  | 'monitoring'
  | 'host_action'
  | 'task_service'
  | 'config';

export interface AuditEntry {
  id: string;
  timestamp: number;
  formattedTime: string;
  severity: AuditSeverity;
  category: AuditCategory;
  actor: string;
  target?: string;
  message: string;
  cycleId?: number;
}

export type RestartPhase =
  | 'idle'
  | 'stopping_services'
  | 'draining'
  | 'restarting_services'
  | 'completed';

export interface SystemStateSnapshot {
  appStartedAt: number;
  scanIntervalSec: number;
  nextScanInSec: number;
  totalScanCycles: number;
  autoRestartEnabled: boolean;
  autoRestartIntervalSec: number;
  nextRestartInSec: number;
  lastRestartAt: number | null;
  totalAutoRestarts: number;
  restartPhase: RestartPhase;
  restartPhaseDetail: string;
  sections: Record<string, HostRuntimeState[]>;
  tasks: ManagedTask[];
  auditLogs: AuditEntry[];
  summary: {
    totalHosts: number;
    onlineHosts: number;
    alertHosts: number;
    offlineHosts: number;
    pausedHosts: number;
    runningTasks: number;
    totalTasks: number;
    avgLatencyMs: number;
    overallSlaPct: number;
  };
}
