import React from 'react';
import {
  Activity,
  AlertTriangle,
  Monitor,
  Pause,
  Trash2,
  Tv,
  WifiOff,
} from 'lucide-react';
import type { HostRuntimeState } from '../types';

interface HostRowProps {
  item: HostRuntimeState;
  onPause: (host: string, section: string) => void;
  onActivate: (host: string, section: string) => void;
  onVnc: (host: string, section: string) => void;
  onReset: (host: string, section: string) => void;
  onRemove: (section: string, host: string) => void;
}

function formatDowntime(downSince: number | null): string {
  if (!downSince) return '00:00';
  const sec = Math.max(0, Math.floor((Date.now() - downSince) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const HostRow: React.FC<HostRowProps> = ({
  item,
  onPause,
  onActivate,
  onVnc,
  onReset,
  onRemove,
}) => {
  const isPeps = item.sourceGroup === 'peps' || item.section.toLowerCase().includes('peps');
  const isAlert = item.state === 'alert';
  const isOffline = item.state === 'offline';
  const isPaused = item.state === 'paused';
  const isOnline = item.state === 'online';

  const borderClass = isAlert
    ? 'border-red-500 animate-alert-border bg-red-50/40 dark:bg-red-950/20'
    : isOffline
      ? 'border-amber-400/80 dark:border-amber-500/60 bg-amber-50/30 dark:bg-amber-950/15'
      : isPaused
        ? 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 opacity-85'
        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-slate-300 dark:hover:border-slate-700';

  const SectionIcon = item.section.toLowerCase().includes('painel')
    ? Tv
    : item.section.toLowerCase().includes('totem')
      ? Monitor
      : Activity;

  const latencyLabel = item.latencyMs !== null && item.latencyMs > 0 ? `${item.latencyMs}ms` : '<1ms';

  const statusBadge = (
    <div className="flex items-center justify-end gap-1 text-[11px] font-semibold tabular-nums shrink-0 whitespace-nowrap">
      {isOnline && (
        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
          <Activity className="h-3 w-3 shrink-0" />
          Online · {latencyLabel}
        </span>
      )}
      {isAlert && (
        <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          Alerta {item.failures}/10 · {formatDowntime(item.downSince)}
        </span>
      )}
      {isOffline && (
        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
          <WifiOff className="h-3 w-3 shrink-0" />
          Offline · {formatDowntime(item.downSince)}
        </span>
      )}
      {isPaused && (
        <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400">
          <Pause className="h-3 w-3 shrink-0" />
          Pausado (Z)
        </span>
      )}
      {item.state === 'pending' && (
        <span className="text-slate-500 dark:text-slate-400">Verificando...</span>
      )}
    </div>
  );

  // PEPS: linha super compacta sem botões de apoio
  if (isPeps) {
    return (
      <div
        className={`flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-lg border transition-colors duration-150 overflow-hidden ${borderClass}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
              isOnline
                ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                : isAlert
                  ? 'border-red-200 dark:border-red-800 bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400'
                  : isOffline
                    ? 'border-amber-200 dark:border-amber-800 bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            <SectionIcon className="h-3 w-3" />
          </div>

          <div className="flex items-baseline gap-1.5 min-w-0 flex-1 overflow-hidden">
            <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 shrink-0">
              {item.host}
            </span>
            {item.ip && (
              <span className="hidden sm:inline font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                · {item.ip}
              </span>
            )}
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              — {item.desc || 'Sem descrição'}
            </span>
          </div>
        </div>

        {statusBadge}
      </div>
    );
  }

  // Painéis & Totens: card compacto de 2 linhas com leitura completa e botões Z A V R X
  return (
    <div
      className={`flex flex-col gap-1 px-2.5 py-2 rounded-lg border transition-colors duration-150 overflow-hidden ${borderClass}`}
    >
      {/* Linha 1: Ícone + Hostname + IP à esquerda | Status + Ping à direita */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
              isOnline
                ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                : isAlert
                  ? 'border-red-200 dark:border-red-800 bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400'
                  : isOffline
                    ? 'border-amber-200 dark:border-amber-800 bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            <SectionIcon className="h-3 w-3" />
          </div>

          <div className="flex items-baseline gap-1.5 min-w-0 flex-1 overflow-hidden">
            <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {item.host}
            </span>
            {item.ip && (
              <span className="hidden sm:inline font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                · {item.ip}
              </span>
            )}
          </div>
        </div>

        {statusBadge}
      </div>

      {/* Linha 2: Descrição legível à esquerda | Botões compactos Z A V R X à direita */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate min-w-0 flex-1">
          {item.desc || 'Sem descrição'}
        </p>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onPause(item.host, item.section)}
            title="[Z] Zerar alertas e pausar monitoramento"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-orange-200 dark:border-orange-900/60 bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/60 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Z
          </button>

          <button
            type="button"
            onClick={() => onActivate(item.host, item.section)}
            title="[A] Ativar monitoramento"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            A
          </button>

          <button
            type="button"
            onClick={() => onVnc(item.host, item.section)}
            title="[V] Abrir acesso remoto UltraVNC"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            V
          </button>

          <button
            type="button"
            onClick={() => onReset(item.host, item.section)}
            title="[R] Reiniciar estação remotamente (shutdown /r)"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            R
          </button>

          <button
            type="button"
            onClick={() => onRemove(item.section, item.host)}
            title="[X] Remover dispositivo do JSON"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/60 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
