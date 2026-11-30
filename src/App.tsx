import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Clock,
  FileSpreadsheet,
  Layers,
  ListChecks,
  Menu,
  Monitor,
  Moon,
  Pause,
  Play,
  Plus,
  Power,
  RefreshCw,
  Search,
  ServerCog,
  ShieldCheck,
  Sliders,
  Sun,
  Trash2,
  Tv,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ConfigGroup, HostMode, HostRuntimeState, SystemStateSnapshot } from './types';
import { HostRow } from './components/HostRow';
import {
  AddHostModal,
  BatchRemoveModal,
  ConfirmModal,
  ImportJsonModal,
  ManualModal,
  VncModal,
} from './components/Modals';
import { TasksPanel } from './components/TasksPanel';
import { AuditCyclePanel, formatCountdown } from './components/AuditCyclePanel';
import { ConfigSlaPanel } from './components/ConfigSlaPanel';
import { playCriticalAlertBeep } from './utils/sound';

type NavTab = 'painel' | 'dispositivos' | 'tarefas' | 'auditoria' | 'config';
type StatusFilter = 'all' | 'online' | 'alert' | 'offline_paused';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'painel', label: 'Painel Central', icon: Layers },
  { id: 'dispositivos', label: 'Dispositivos & Hosts', icon: Monitor },
  { id: 'tarefas', label: 'Tarefas & Serviços', icon: ListChecks },
  { id: 'auditoria', label: 'Ciclo 3h & Auditoria', icon: ShieldCheck },
  { id: 'config', label: 'JSON, SLA & Export', icon: Sliders },
];

function formatSectionLabel(sectionName: string): string {
  if (sectionName.toLowerCase().startsWith('peps_')) {
    return `PEPS · ${sectionName.slice(5).toUpperCase()}`;
  }
  return sectionName.toUpperCase();
}

export default function App() {
  const [snapshot, setSnapshot] = useState<SystemStateSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('painel');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('noc_theme') === 'dark';
  });
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedSectionTab, setSelectedSectionTab] = useState<string>('all');
  const [scanning, setScanning] = useState(false);

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [vncInfo, setVncInfo] = useState<{ host: string; target: string } | null>(null);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    danger: boolean;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Confirmar',
    danger: false,
    onConfirm: () => {},
  });

  const prevOfflineRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('noc_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('noc_theme', 'light');
    }
  }, [darkMode]);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) return;
      const data = (await res.json()) as SystemStateSnapshot;

      // Detect newly offline hosts (10/10 failures) and trigger audio alert
      const currentOffline = new Set<string>();
      for (const list of Object.values(data.sections)) {
        for (const h of list) {
          if (h.state === 'offline') {
            const uid = `${h.sourceGroup || 'paineis_totens'}::${h.section}::${h.host}`;
            currentOffline.add(uid);
            if (!prevOfflineRef.current.has(uid) && soundEnabled) {
              playCriticalAlertBeep();
            }
          }
        }
      }
      prevOfflineRef.current = currentOffline;
      setSnapshot(data);
    } catch {
      // keep existing state on transient poll error
    }
  }, [soundEnabled]);

  useEffect(() => {
    void fetchState();
    const timer = setInterval(() => {
      void fetchState();
    }, 1000);
    return () => clearInterval(timer);
  }, [fetchState]);

  const postAction = async (url: string, method: 'POST' | 'PUT' | 'DELETE' = 'POST', body?: unknown) => {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.summary) {
        setSnapshot(data as SystemStateSnapshot);
      } else if (data && data.snapshot) {
        setSnapshot(data.snapshot as SystemStateSnapshot);
      } else {
        await fetchState();
      }
    }
    return res;
  };

  const handleScanNow = async () => {
    setScanning(true);
    await postAction('/api/scan');
    setScanning(false);
  };

  const handlePauseHost = (host: string, section: string) => {
    void postAction(`/api/hosts/${encodeURIComponent(host)}/pause?section=${encodeURIComponent(section)}`);
  };

  const handleActivateHost = (host: string, section: string) => {
    void postAction(`/api/hosts/${encodeURIComponent(host)}/activate?section=${encodeURIComponent(section)}`);
  };

  const handleVncHost = async (host: string, section: string) => {
    const res = await fetch(`/api/hosts/${encodeURIComponent(host)}/vnc?section=${encodeURIComponent(section)}`, { method: 'POST' });
    if (res.ok) {
      const data = (await res.json()) as { host: string; target: string; snapshot: SystemStateSnapshot };
      setSnapshot(data.snapshot);
      setVncInfo({ host: data.host, target: data.target });
    }
  };

  const handleResetHost = (host: string, section: string) => {
    setConfirmState({
      open: true,
      title: `Reiniciar ${host}?`,
      description: `Será enviado o comando remoto de reinicialização (shutdown /r) para \\\\${host} (${formatSectionLabel(section)}) e o evento será gravado na auditoria.`,
      confirmLabel: 'Reiniciar Dispositivo',
      danger: true,
      onConfirm: () => {
        void postAction(`/api/hosts/${encodeURIComponent(host)}/reset?section=${encodeURIComponent(section)}`);
      },
    });
  };

  const handleRemoveHost = (section: string, host: string) => {
    setConfirmState({
      open: true,
      title: `Remover ${host}?`,
      description: `O dispositivo será removido da seção "${formatSectionLabel(section)}" no arquivo JSON correspondente.`,
      confirmLabel: 'Remover do JSON',
      danger: true,
      onConfirm: () => {
        void postAction(`/api/hosts/${encodeURIComponent(section)}/${encodeURIComponent(host)}`, 'DELETE');
      },
    });
  };

  const handleResetGroup = (section: string, count: number) => {
    setConfirmState({
      open: true,
      title: `Reiniciar seção ${section.toUpperCase()}?`,
      description: `Esta ação enviará comando de reinício remoto para todos os ${count} dispositivo(s) cadastrados em ${section.toUpperCase()}.`,
      confirmLabel: `Reiniciar ${section.toUpperCase()}`,
      danger: true,
      onConfirm: () => {
        void postAction('/api/reset-group', 'POST', { section });
      },
    });
  };

  const handleResetAll = () => {
    const total = snapshot?.summary.totalHosts ?? 0;
    setConfirmState({
      open: true,
      title: 'Confirmar RESET GERAL (Tudo)?',
      description: `ATENÇÃO: Todos os ${total} dispositivos de todas as seções receberão comando de reinício remoto simultâneo.`,
      confirmLabel: 'Executar Reset Geral',
      danger: true,
      onConfirm: () => {
        void postAction('/api/reset-all');
      },
    });
  };

  const handleTriggerRestartNow = () => {
    setConfirmState({
      open: true,
      title: 'Executar Ciclo de Reinício Completo Agora?',
      description:
        'O sistema irá parar todos os serviços e tarefas em execução, gravar os dados de SLA, reiniciar todos os serviços logo em seguida e registrar a auditoria automática.',
      confirmLabel: 'Parar e Reiniciar Serviços',
      danger: false,
      onConfirm: () => {
        void postAction('/api/system/restart', 'POST', {
          reason: 'Ciclo completo disparado manualmente pelo operador',
        });
      },
    });
  };

  const handleAddHost = async (payload: {
    section: string;
    host: string;
    desc: string;
    ip?: string;
    mode: HostMode;
  }) => {
    const res = await postAction('/api/hosts', 'POST', payload);
    return res.ok;
  };

  const handleBatchRemove = async (items: Array<{ section: string; host: string }>) => {
    await postAction('/api/hosts/batch-remove', 'POST', { items });
  };

  const handleImportSeparatedJson = async (group: ConfigGroup, payload: unknown) => {
    const endpoint = group === 'peps' ? '/api/config/peps' : '/api/config/paineis-totens';
    const res = await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return { ok: false, error: (err as { error?: string }).error || 'Erro ao importar JSON.' };
    }
    const snap = (await res.json()) as SystemStateSnapshot;
    setSnapshot(snap);
    return { ok: true };
  };

  const filteredSections = useMemo(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();

    return Object.entries(snapshot.sections)
      .filter(([sec]) => selectedSectionTab === 'all' || sec === selectedSectionTab)
      .map(([sectionName, list]) => {
        const filtered = list.filter((item) => {
          if (q && !item.host.toLowerCase().includes(q) && !item.desc.toLowerCase().includes(q)) {
            return false;
          }
          if (statusFilter === 'online') return item.state === 'online';
          if (statusFilter === 'alert') return item.state === 'alert';
          if (statusFilter === 'offline_paused') return item.state === 'offline' || item.state === 'paused';
          return true;
        });
        return { sectionName, totalInSection: list.length, items: filtered };
      });
  }, [snapshot, searchQuery, statusFilter, selectedSectionTab]);

  const activeNavTitle = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Painel Central';
  const sectionNames = snapshot ? Object.keys(snapshot.sections) : ['paineis', 'totens', 'peps'];
  const isRestartingCycle =
    snapshot && snapshot.restartPhase !== 'idle' && snapshot.restartPhase !== 'completed';

  return (
    <div className="min-h-screen bg-slate-100/80 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          {/* Brand */}
          <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
            <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              Central PEPS
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Navigation */}
          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Bottom Controls & 3h Timer Summary */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          {snapshot && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('auditoria');
                setMobileMenuOpen(false);
              }}
              className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 hover:border-blue-300 dark:hover:border-blue-800 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium">Reinício 3h</span>
                <Clock className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {snapshot.autoRestartEnabled
                  ? formatCountdown(snapshot.nextRestartInSec)
                  : 'Desativado'}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {snapshot.totalAutoRestarts} ciclo(s) concluído(s)
              </div>
            </button>
          )}

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              title={darkMode ? 'Alternar para Modo Claro' : 'Alternar para Modo Escuro'}
              className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? 'Silenciar alerta sonoro' : 'Ativar alerta sonoro (10 falhas)'}
              className={`flex items-center justify-center gap-1 py-2 px-2 rounded-xl border text-xs font-medium cursor-pointer ${
                soundEnabled
                  ? 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
              }`}
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              title="Manual Operacional"
              className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="pt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
            ® by Wagner
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (3-zone contract) */}
        <header className="sticky top-0 z-30 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs px-4 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm whitespace-nowrap shrink-0">
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500">Operações</span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
              <h1 className="font-bold text-slate-900 dark:text-slate-100">{activeNavTitle}</h1>
            </div>
          </div>

          {/* Zone 2: Clean inline status metadata (no pills) */}
          <div className="hidden md:flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            <span>
              Próx. varredura{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {snapshot ? `${snapshot.nextScanInSec}s` : '--'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>Ciclo #{snapshot?.totalScanCycles ?? 0}</span>
            <span aria-hidden="true">·</span>
            <span>Latência média {snapshot?.summary.avgLatencyMs ?? 0}ms</span>
          </div>

          {/* Zone 3: Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              disabled={scanning || Boolean(isRestartingCycle)}
              onClick={handleScanNow}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
              Executar Varredura
            </button>
          </div>
        </header>

        {/* Active Restart Cycle Alert Strip */}
        {snapshot && snapshot.restartPhase !== 'idle' && (
          <div
            className={`px-4 lg:px-8 py-2.5 border-b text-xs font-semibold flex items-center justify-between gap-3 ${
              snapshot.restartPhase === 'completed'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 ${
                  snapshot.restartPhase !== 'completed' ? 'animate-spin' : ''
                }`}
              />
              <span>{snapshot.restartPhaseDetail}</span>
            </div>
            <span className="font-mono uppercase">{snapshot.restartPhase.replace('_', ' ')}</span>
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto space-y-4">
          {!snapshot ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-20 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
                />
              ))}
            </div>
          ) : (
            <>
              {/* VIEW 1: PAINEL CENTRAL (Unified Overview) OR VIEW 2: DISPOSITIVOS */}
              {(activeTab === 'painel' || activeTab === 'dispositivos') && (
                <div className="space-y-4">
                  {/* 4-Column KPI Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
                      <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                        <span>Total de Dispositivos</span>
                        <Monitor className="h-4 w-4 text-slate-400" />
                      </div>
                      <div className="mt-1.5 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {snapshot.summary.totalHosts}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {sectionNames.length} seções ativas · SLA {snapshot.summary.overallSlaPct}%
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
                      <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                        <span>Online &amp; Nominal</span>
                        <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      </div>
                      <div className="mt-1.5 font-display text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {snapshot.summary.onlineHosts}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        Latência média {snapshot.summary.avgLatencyMs}ms
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
                      <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                        <span>Atenção / Offline</span>
                        <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />
                      </div>
                      <div className="mt-1.5 font-display text-2xl font-bold text-red-600 dark:text-red-400 tabular-nums">
                        {snapshot.summary.alertHosts + snapshot.summary.offlineHosts}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {snapshot.summary.alertHosts} em alerta · {snapshot.summary.offlineHosts} offline · {snapshot.summary.pausedHosts} pausados
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
                      <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                        <span>Serviços &amp; Ciclo 3h</span>
                        <ServerCog className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      </div>
                      <div className="mt-1.5 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {snapshot.summary.runningTasks}/{snapshot.summary.totalTasks}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        Auto-reinício em {formatCountdown(snapshot.nextRestartInSec)}
                      </div>
                    </div>
                  </div>

                  {/* Unified Action & Filter Bar */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
                    <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3">
                      {/* Search & Status Segmented Filter */}
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 min-w-0">
                        <div className="relative flex-1 min-w-[240px] max-w-md">
                          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Filtrar por host ou descrição..."
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>

                        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto shrink-0">
                          {[
                            { id: 'all', label: 'Todos' },
                            { id: 'online', label: 'Online' },
                            { id: 'alert', label: 'Alertas' },
                            { id: 'offline_paused', label: 'Offline / Pausados' },
                          ].map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setStatusFilter(f.id as StatusFilter)}
                              className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                statusFilter === f.id
                                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Global Management Buttons (from PEPSv5 + Panelv4 + 3h Restart) */}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAddModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Adicionar Host
                        </button>

                        <button
                          type="button"
                          onClick={() => setImportModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-xs font-semibold text-blue-700 dark:text-blue-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Importar JSON
                        </button>

                        <button
                          type="button"
                          onClick={() => setBatchModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-500" />
                          Remover em Lote
                        </button>

                        <a
                          href="/api/sla/csv"
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-emerald-700 dark:text-emerald-400 transition-colors whitespace-nowrap shrink-0"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          Relatório SLA
                        </a>

                        <button
                          type="button"
                          onClick={handleTriggerRestartNow}
                          disabled={Boolean(isRestartingCycle)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 text-xs font-semibold text-sky-800 dark:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${isRestartingCycle ? 'animate-spin' : ''}`} />
                          Reiniciar Serviços
                        </button>

                        <button
                          type="button"
                          onClick={handleResetAll}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Power className="h-3.5 w-3.5" />
                          Reset Geral
                        </button>
                      </div>
                    </div>

                    {/* Section Tabs */}
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 overflow-x-auto">
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-medium shrink-0">
                        Seção:
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedSectionTab('all')}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          selectedSectionTab === 'all'
                            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Todas ({snapshot.summary.totalHosts})
                      </button>
                      {Object.entries(snapshot.sections).map(([sec, list]) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setSelectedSectionTab(sec)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            selectedSectionTab === sec
                              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {formatSectionLabel(sec)} ({list.length})
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Multi-Section Monitoring Columns / Grid */}
                  <div
                    className={`grid grid-cols-1 ${
                      filteredSections.length === 1 ? 'xl:grid-cols-1' : 'xl:grid-cols-2'
                    } gap-5`}
                  >
                    {filteredSections.map(({ sectionName, totalInSection, items }, idx) => {
                      const onlineCount = items.filter((i) => i.state === 'online').length;
                      const isPeps = items[0]?.sourceGroup === 'peps' || sectionName.toLowerCase().includes('peps');
                      const isLastOdd =
                        filteredSections.length > 1 &&
                        filteredSections.length % 2 === 1 &&
                        idx === filteredSections.length - 1;
                      const SecIcon = sectionName.toLowerCase().includes('painel')
                        ? Tv
                        : sectionName.toLowerCase().includes('totem')
                          ? Monitor
                          : Activity;

                      return (
                        <section
                          key={sectionName}
                          className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col ${
                            isLastOdd ? 'xl:col-span-2' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-100 dark:border-slate-800">
                            <div className="flex items-center gap-2 min-w-0">
                              <SecIcon className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                {formatSectionLabel(sectionName)}
                              </h2>
                              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                                · {onlineCount}/{totalInSection} online
                              </span>
                            </div>

                            {!isPeps && (
                              <button
                                type="button"
                                onClick={() => handleResetGroup(sectionName, totalInSection)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Reset {formatSectionLabel(sectionName)}
                              </button>
                            )}
                          </div>

                          <div
                            className={
                              filteredSections.length === 1
                                ? 'grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-2 pr-0.5'
                                : isLastOdd
                                  ? 'grid grid-cols-1 md:grid-cols-2 gap-1.5 max-h-[600px] overflow-y-auto pr-0.5'
                                  : 'space-y-1.5 max-h-[600px] overflow-y-auto pr-0.5'
                            }
                          >
                            {items.length > 0 ? (
                              items.map((hostItem: HostRuntimeState) => (
                                <HostRow
                                  key={`${sectionName}-${hostItem.host}`}
                                  item={hostItem}
                                  onPause={handlePauseHost}
                                  onActivate={handleActivateHost}
                                  onVnc={handleVncHost}
                                  onReset={handleResetHost}
                                  onRemove={handleRemoveHost}
                                />
                              ))
                            ) : (
                              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 col-span-full">
                                Nenhum dispositivo encontrado nesta seção para o filtro atual.
                              </div>
                            )}
                          </div>
                        </section>
                      );
                    })}
                  </div>

                  {/* Centralized Tasks & Recent Audit Summary (shown on Painel Central) */}
                  {activeTab === 'painel' && (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                      {/* Quick Task Orchestrator */}
                      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                        <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              Serviços &amp; Tarefas Centralizadas
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {snapshot.summary.runningTasks} de {snapshot.summary.totalTasks} serviços ativos
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveTab('tarefas')}
                            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Gerenciar Tarefas
                          </button>
                        </div>

                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {snapshot.tasks.slice(0, 5).map((task) => (
                            <div
                              key={task.id}
                              className="py-2.5 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {task.name}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  {task.status === 'running' ? 'Em execução' : task.status} · {task.executions} execuções · cada {task.intervalSec}s
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => void postAction(`/api/tasks/${task.id}/toggle`)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                                  task.status === 'running'
                                    ? 'border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                    : 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                }`}
                              >
                                {task.status === 'running' ? (
                                  <>
                                    <Pause className="h-3 w-3" /> Pausar
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3 w-3" /> Iniciar
                                  </>
                                )}
                              </button>
                            </div>
                          ))}
                        </div>
                      </section>

                      {/* Recent Audit Feed */}
                      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                        <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              Auditoria Automática Recente
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Últimos eventos gravados no histórico
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveTab('auditoria')}
                            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Ver Auditoria &amp; Ciclo 3h
                          </button>
                        </div>

                        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[240px] overflow-y-auto">
                          {snapshot.auditLogs.slice(0, 8).map((log) => (
                            <div key={log.id} className="py-2 flex items-start justify-between gap-3 text-xs">
                              <div className="min-w-0">
                                <span
                                  className={`font-semibold ${
                                    log.severity === 'critical'
                                      ? 'text-red-600 dark:text-red-400'
                                      : log.severity === 'warning'
                                        ? 'text-amber-600 dark:text-amber-400'
                                        : log.severity === 'success'
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : 'text-blue-600 dark:text-blue-400'
                                  }`}
                                >
                                  {log.actor}
                                </span>
                                <span className="text-slate-400"> · </span>
                                <span className="text-slate-700 dark:text-slate-300">{log.message}</span>
                              </div>
                              <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                                {log.formattedTime.split(' ')[1]}
                              </span>
                            </div>
                          ))}
                        </div>
                      </section>
                    </div>
                  )}
                </div>
              )}

              {/* VIEW 3: TAREFAS & SERVIÇOS */}
              {activeTab === 'tarefas' && (
                <TasksPanel
                  tasks={snapshot.tasks}
                  restartPhase={snapshot.restartPhase}
                  restartPhaseDetail={snapshot.restartPhaseDetail}
                  onToggleTask={(id) => void postAction(`/api/tasks/${id}/toggle`)}
                  onRestartTask={(id) => void postAction(`/api/tasks/${id}/restart`)}
                  onCreateTask={async (payload) => {
                    await postAction('/api/tasks', 'POST', payload);
                  }}
                  onDeleteTask={(id) => void postAction(`/api/tasks/${id}`, 'DELETE')}
                />
              )}

              {/* VIEW 4: CICLO 3H & AUDITORIA */}
              {activeTab === 'auditoria' && (
                <AuditCyclePanel
                  autoRestartEnabled={snapshot.autoRestartEnabled}
                  autoRestartIntervalSec={snapshot.autoRestartIntervalSec}
                  nextRestartInSec={snapshot.nextRestartInSec}
                  lastRestartAt={snapshot.lastRestartAt}
                  totalAutoRestarts={snapshot.totalAutoRestarts}
                  restartPhase={snapshot.restartPhase}
                  restartPhaseDetail={snapshot.restartPhaseDetail}
                  auditLogs={snapshot.auditLogs}
                  onTriggerRestartNow={handleTriggerRestartNow}
                  onUpdateSettings={(s) => void postAction('/api/system/settings', 'PUT', s)}
                />
              )}

              {/* VIEW 5: CONFIGURAÇÃO JSON & SLA */}
              {activeTab === 'config' && (
                <ConfigSlaPanel
                  sections={snapshot.sections}
                  scanIntervalSec={snapshot.scanIntervalSec}
                  onUpdateSettings={(s) => void postAction('/api/system/settings', 'PUT', s)}
                  onReloadConfig={() => void fetchState()}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <AddHostModal
        open={addModalOpen}
        existingSections={sectionNames}
        onAdd={handleAddHost}
        onClose={() => setAddModalOpen(false)}
      />

      <ImportJsonModal
        open={importModalOpen}
        onImport={handleImportSeparatedJson}
        onClose={() => setImportModalOpen(false)}
      />

      {snapshot && (
        <BatchRemoveModal
          open={batchModalOpen}
          sections={snapshot.sections}
          onBatchRemove={handleBatchRemove}
          onClose={() => setBatchModalOpen(false)}
        />
      )}

      <VncModal info={vncInfo} onClose={() => setVncInfo(null)} />
      <ManualModal open={manualOpen} onClose={() => setManualOpen(false)} />

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel={confirmState.confirmLabel}
        danger={confirmState.danger}
        onConfirm={confirmState.onConfirm}
        onClose={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
