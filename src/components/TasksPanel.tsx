import React, { useState } from 'react';
import {
  Pause,
  Play,
  Plus,
  RefreshCw,
  ServerCog,
  Trash2,
} from 'lucide-react';
import type { ManagedTask, RestartPhase } from '../types';

interface TasksPanelProps {
  tasks: ManagedTask[];
  restartPhase: RestartPhase;
  restartPhaseDetail: string;
  onToggleTask: (id: string) => void;
  onRestartTask: (id: string) => void;
  onCreateTask: (payload: {
    name: string;
    category: ManagedTask['category'];
    description: string;
    intervalSec: number;
    autoRestartEnabled: boolean;
    critical: boolean;
  }) => Promise<void>;
  onDeleteTask: (id: string) => void;
}

const CATEGORY_LABELS: Record<ManagedTask['category'], string> = {
  painel: 'Painéis',
  totem: 'Totens',
  peps: 'Estações PEPS',
  monitoramento: 'Monitoramento',
  auditoria: 'Auditoria',
  manutencao: 'Manutenção',
};

function formatTimeAgo(ts: number | null): string {
  if (!ts) return 'Aguardando execução';
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 60) return `há ${diff}s`;
  const m = Math.floor(diff / 60);
  if (m < 60) return `há ${m}min`;
  const h = Math.floor(m / 60);
  return `há ${h}h`;
}

export const TasksPanel: React.FC<TasksPanelProps> = ({
  tasks,
  restartPhase,
  restartPhaseDetail,
  onToggleTask,
  onRestartTask,
  onCreateTask,
  onDeleteTask,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ManagedTask['category']>('manutencao');
  const [description, setDescription] = useState('');
  const [intervalSec, setIntervalSec] = useState(60);
  const [autoRestartEnabled, setAutoRestartEnabled] = useState(true);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreateTask({
      name: name.trim(),
      category,
      description: description.trim(),
      intervalSec: Math.max(5, intervalSec),
      autoRestartEnabled,
      critical: false,
    });
    setName('');
    setDescription('');
    setIntervalSec(60);
    setShowCreate(false);
  };

  const isCycling = restartPhase !== 'idle' && restartPhase !== 'completed';

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Central de Tarefas e Serviços
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Controle unificado dos serviços em execução e integração direta com o reinício automático de 3 horas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Nova Tarefa
        </button>
      </div>

      {/* Live Cycle Banner */}
      {isCycling && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex items-center gap-3">
          <RefreshCw className="h-4 w-4 text-amber-600 dark:text-amber-400 animate-spin shrink-0" />
          <span className="text-sm font-medium text-amber-900 dark:text-amber-200">
            {restartPhaseDetail}
          </span>
        </div>
      )}

      {/* Create Form */}
      {showCreate && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Cadastrar Nova Tarefa Operacional
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nome do Serviço / Tarefa *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ex: Limpeza de Cache Painéis"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ManagedTask['category'])}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Intervalo (segundos)
              </label>
              <input
                type="number"
                min={5}
                max={86400}
                value={intervalSec}
                onChange={(e) => setIntervalSec(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Descrição
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="O que esta tarefa executa no painel centralizado..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <label className="flex items-center gap-2 pt-4 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRestartEnabled}
                onChange={(e) => setAutoRestartEnabled(e.target.checked)}
                className="h-4 w-4 rounded accent-blue-600"
              />
              Incluir no auto-reinício de 3h
            </label>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-semibold text-white cursor-pointer"
            >
              Salvar Tarefa
            </button>
          </div>
        </form>
      )}

      {/* Services Table / Grid */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Serviço / Tarefa</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Intervalo</th>
                <th className="py-3 px-4 text-right">Execuções</th>
                <th className="py-3 px-4">Última Execução</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {tasks.map((task) => {
                const statusInfo = {
                  running: { text: 'Em execução', cls: 'text-emerald-700 dark:text-emerald-400' },
                  stopping: { text: 'Parando...', cls: 'text-amber-700 dark:text-amber-400' },
                  stopped: { text: 'Parado', cls: 'text-red-700 dark:text-red-400' },
                  restarting: { text: 'Reiniciando...', cls: 'text-sky-700 dark:text-sky-400' },
                  paused: { text: 'Pausado', cls: 'text-slate-500 dark:text-slate-400' },
                }[task.status];

                return (
                  <tr
                    key={task.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          <ServerCog className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {task.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {CATEGORY_LABELS[task.category]} · {task.description}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={`text-xs font-semibold ${statusInfo.cls}`}>
                        {statusInfo.text}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {task.intervalSec}s
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                      {task.executions}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatTimeAgo(task.lastRunAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isCycling}
                          onClick={() => onToggleTask(task.id)}
                          title={task.status === 'running' ? 'Pausar tarefa' : 'Iniciar tarefa'}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                            task.status === 'running'
                              ? 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
                              : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100'
                          }`}
                        >
                          {task.status === 'running' ? (
                            <>
                              <Pause className="h-3.5 w-3.5" />
                              Pausar
                            </>
                          ) : (
                            <>
                              <Play className="h-3.5 w-3.5" />
                              Iniciar
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={isCycling}
                          onClick={() => onRestartTask(task.id)}
                          title="Reiniciar serviço"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-40"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        {!task.critical && (
                          <button
                            type="button"
                            disabled={isCycling}
                            onClick={() => onDeleteTask(task.id)}
                            title="Remover tarefa"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 cursor-pointer disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
