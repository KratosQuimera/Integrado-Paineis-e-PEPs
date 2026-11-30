import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Save,
  Upload,
} from 'lucide-react';
import type { ConfigGroup, HostRuntimeState, MachineConfigMap } from '../types';

interface ConfigSlaPanelProps {
  sections: Record<string, HostRuntimeState[]>;
  scanIntervalSec: number;
  onUpdateSettings: (settings: { scanIntervalSec?: number }) => void;
  onReloadConfig: () => void;
}

interface JsonEditorCardProps {
  title: string;
  subtitle: string;
  filename: string;
  endpoint: string;
  group: ConfigGroup;
  onReloadConfig: () => void;
}

const JsonEditorCard: React.FC<JsonEditorCardProps> = ({
  title,
  subtitle,
  filename,
  endpoint,
  onReloadConfig,
}) => {
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [savedFeedback, setSavedFeedback] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadConfig = async () => {
    try {
      const res = await fetch(endpoint);
      const data = (await res.json()) as MachineConfigMap;
      setJsonText(JSON.stringify(data, null, 2));
      setJsonError('');
    } catch {
      setJsonError(`Não foi possível carregar ${filename}.`);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, [endpoint]);

  const applyJsonPayload = async (rawText: string) => {
    setJsonError('');
    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object') {
        setJsonError('O arquivo JSON deve conter um objeto ou lista válida.');
        return;
      }
      const res = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      if (!res.ok) {
        const err = await res.json();
        setJsonError(err.error || 'Erro ao salvar configuração.');
        return;
      }
      setJsonText(JSON.stringify(parsed, null, 2));
      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 2200);
      onReloadConfig();
    } catch (e) {
      setJsonError(`JSON inválido: ${e instanceof Error ? e.message : 'erro de sintaxe'}`);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await applyJsonPayload(text);
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {subtitle} · <span className="font-mono">{filename}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            Importar .json
          </button>

          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Baixar
          </button>

          <button
            type="button"
            onClick={loadConfig}
            title="Recarregar do servidor"
            className="inline-flex items-center justify-center p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void applyJsonPayload(jsonText)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            {savedFeedback ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            {savedFeedback ? 'Importado!' : 'Aplicar'}
          </button>
        </div>
      </div>

      <textarea
        value={jsonText}
        onChange={(e) => setJsonText(e.target.value)}
        spellCheck={false}
        className="mt-3 flex-1 min-h-[300px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 font-mono text-xs text-slate-800 dark:text-slate-200 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
      />

      {jsonError && (
        <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">{jsonError}</p>
      )}
    </div>
  );
};

export const ConfigSlaPanel: React.FC<ConfigSlaPanelProps> = ({
  sections,
  scanIntervalSec,
  onUpdateSettings,
  onReloadConfig,
}) => {
  const allHosts = useMemo(() => {
    const arr: HostRuntimeState[] = [];
    for (const list of Object.values(sections)) {
      arr.push(...list);
    }
    return arr;
  }, [sections]);

  return (
    <div className="space-y-6">
      {/* Top Export & Scan Interval Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Importação Separada de JSON, Relatório SLA &amp; Desktop
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Importe ou edite separadamente o JSON de <strong>Painéis e Totens</strong> e o JSON de <strong>Estações PEPS</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href="/api/sla/csv"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Exportar Relatório SLA (.csv)
          </a>

          <a
            href="/api/export-python"
            download="Central_PEPS_Panel_Unificado.py"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Code2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            Baixar Script Python Unificado (.py)
          </a>
        </div>
      </div>

      {/* Separated JSON Editors: Painéis & Totens vs PEPS */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        <JsonEditorCard
          title="1. JSON de Painéis e Totens"
          subtitle="Painéis de chamada e totens"
          filename="config_paineis_totens.json"
          endpoint="/api/config/paineis-totens"
          group="paineis_totens"
          onReloadConfig={onReloadConfig}
        />

        <JsonEditorCard
          title="2. JSON de Estações PEPS"
          subtitle="Terminais clínicos PEPS"
          filename="config_peps.json"
          endpoint="/api/config/peps"
          group="peps"
          onReloadConfig={onReloadConfig}
        />
      </div>

      {/* Scan Interval + SLA Matrix */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Disponibilidade SLA em Tempo Real
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Métricas acumuladas por estação ({allHosts.length} dispositivos monitorados)
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Intervalo de varredura ICMP:
            </span>
            {[10, 30, 60].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onUpdateSettings({ scanIntervalSec: sec })}
                className={`px-2.5 py-1 rounded-lg border font-mono font-medium cursor-pointer ${
                  scanIntervalSec === sec
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 overflow-y-auto max-h-[360px] rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2.5 px-3">Host</th>
                <th className="py-2.5 px-3">Seção</th>
                <th className="py-2.5 px-3">Origem JSON</th>
                <th className="py-2.5 px-3 text-right">Online</th>
                <th className="py-2.5 px-3 text-right">Offline</th>
                <th className="py-2.5 px-3 text-right">SLA %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {allHosts.map((h) => {
                const total = h.onlineChecks + h.offlineChecks;
                const pct = total > 0 ? (h.onlineChecks / total) * 100 : 100;
                return (
                  <tr key={`${h.sourceGroup || 'pt'}-${h.section}-${h.host}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {h.host}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 uppercase">
                      {h.section}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                      {h.sourceGroup === 'peps' ? 'PEPS' : 'Painéis & Totens'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {h.onlineChecks}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-red-600 dark:text-red-400 tabular-nums">
                      {h.offlineChecks}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {pct.toFixed(1)}%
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
