import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { AuditCategory, AuditEntry, AuditSeverity, RestartPhase } from '../types';

interface AuditCyclePanelProps {
  autoRestartEnabled: boolean;
  autoRestartIntervalSec: number;
  nextRestartInSec: number;
  lastRestartAt: number | null;
  totalAutoRestarts: number;
  restartPhase: RestartPhase;
  restartPhaseDetail: string;
  auditLogs: AuditEntry[];
  onTriggerRestartNow: () => void;
  onUpdateSettings: (settings: {
    autoRestartEnabled?: boolean;
    autoRestartIntervalSec?: number;
  }) => void;
}

export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const PHASES: Array<{ key: RestartPhase; label: string }> = [
  { key: 'stopping_services', label: '1. Parar Serviços' },
  { key: 'draining', label: '2. Drenagem & SLA' },
  { key: 'restarting_services', label: '3. Reiniciar Tudo' },
  { key: 'completed', label: '4. Auditoria Gravada' },
];

export const AuditCyclePanel: React.FC<AuditCyclePanelProps> = ({
  autoRestartEnabled,
  autoRestartIntervalSec,
  nextRestartInSec,
  lastRestartAt,
  totalAutoRestarts,
  restartPhase,
  restartPhaseDetail,
  auditLogs,
  onTriggerRestartNow,
  onUpdateSettings,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | AuditCategory>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | AuditSeverity>('all');

  const progressPct = useMemo(() => {
    if (autoRestartIntervalSec <= 0) return 0;
    const elapsed = Math.max(0, autoRestartIntervalSec - nextRestartInSec);
    return Math.min(100, Math.round((elapsed / autoRestartIntervalSec) * 100));
  }, [autoRestartIntervalSec, nextRestartInSec]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && entry.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.actor.toLowerCase().includes(q) ||
        (entry.target || '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, searchQuery, categoryFilter, severityFilter]);

  const isCycling = restartPhase !== 'idle' && restartPhase !== 'completed';

  return (
    <div className="space-y-6">
      {/* Auto-Restart 3h Controller Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <Clock className="h-4 w-4" />
              Ciclo Automático de Reinício &amp; Auditoria
            </div>
            <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
              Parada Controlada e Reinício a Cada 3 Horas
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {restartPhaseDetail}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="text-left lg:text-right pr-2">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Próximo ciclo automático
              </div>
              <div className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {autoRestartEnabled ? formatCountdown(nextRestartInSec) : 'Desativado'}
              </div>
            </div>

            <button
              type="button"
              disabled={isCycling}
              onClick={onTriggerRestartNow}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${isCycling ? 'animate-spin' : ''}`} />
              {isCycling ? 'Reiniciando Serviços...' : 'Executar Reinício Agora'}
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5 tabular-nums">
            <span>Progresso do ciclo atual ({progressPct}%)</span>
            <span>
              Ciclos executados: {totalAutoRestarts} · Último reinício:{' '}
              {lastRestartAt ? new Date(lastRestartAt).toLocaleTimeString('pt-BR') : 'Ainda não executado'}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* 4-Step Cycle Phase Indicator */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {PHASES.map((phase) => {
            const active = restartPhase === phase.key;
            const done =
              restartPhase === 'completed' ||
              (restartPhase === 'draining' && phase.key === 'stopping_services') ||
              (restartPhase === 'restarting_services' &&
                (phase.key === 'stopping_services' || phase.key === 'draining'));

            return (
              <div
                key={phase.key}
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 transition-colors ${
                  active
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : done
                      ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-500 dark:text-slate-400'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{phase.label}</span>
              </div>
            );
          })}
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
          <label className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRestartEnabled}
              onChange={(e) => onUpdateSettings({ autoRestartEnabled: e.target.checked })}
              className="h-4 w-4 rounded accent-blue-600"
            />
            Ativar reinício automático programado
          </label>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium">Intervalo do ciclo:</span>
            {[
              { label: '3 Horas (Padrão)', sec: 10800 },
              { label: '1 Hora', sec: 3600 },
              { label: '30 Minutos', sec: 1800 },
              { label: '5 Minutos (Teste)', sec: 300 },
            ].map((opt) => (
              <button
                key={opt.sec}
                type="button"
                onClick={() => onUpdateSettings({ autoRestartIntervalSec: opt.sec })}
                className={`px-3 py-1.5 rounded-lg border font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  autoRestartIntervalSec === opt.sec
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Audit Log Stream */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Log de Atividades para Auditoria Automática
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Registro persistente salvo em disco (<span className="font-mono">historico_auditoria.log</span>)
              </p>
            </div>
          </div>

          <a
            href="/api/audit/download"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Baixar historico_auditoria.log
          </a>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar eventos de auditoria por host, mensagem ou autor..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | AuditCategory)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="all">Todas Categorias</option>
            <option value="auto_restart">Reinício 3h</option>
            <option value="monitoring">Monitoramento</option>
            <option value="host_action">Ações em Hosts</option>
            <option value="task_service">Tarefas &amp; Serviços</option>
            <option value="config">Configuração JSON</option>
            <option value="system">Sistema</option>
          </select>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as 'all' | AuditSeverity)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="all">Todas Severidades</option>
            <option value="success">Sucesso</option>
            <option value="info">Informativo</option>
            <option value="warning">Aviso</option>
            <option value="critical">Crítico</option>
          </select>
        </div>

        {/* Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 max-h-[420px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2.5 px-3.5">Data / Hora</th>
                <th className="py-2.5 px-3.5">Nível</th>
                <th className="py-2.5 px-3.5">Origem</th>
                <th className="py-2.5 px-3.5">Evento Registrado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {filteredLogs.map((log) => {
                const sevClass = {
                  success: 'text-emerald-700 dark:text-emerald-400',
                  info: 'text-blue-700 dark:text-blue-400',
                  warning: 'text-amber-700 dark:text-amber-400',
                  critical: 'text-red-700 dark:text-red-400',
                }[log.severity];

                return (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3.5 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {log.formattedTime}
                    </td>
                    <td className={`py-2.5 px-3.5 font-semibold uppercase whitespace-nowrap ${sevClass}`}>
                      {log.severity}
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {log.actor}
                      {log.target ? ` · ${log.target}` : ''}
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-800 dark:text-slate-200">
                      {log.message}
                    </td>
                  </tr>
                );
              })}
              {filteredLogs.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Nenhum registro encontrado para os filtros aplicados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
