import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  Monitor,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ConfigGroup, HostMode, HostRuntimeState } from '../types';

/* 1. Modal de Confirmação Segura (substitui messagebox / window.confirm) */
interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirmar',
  danger = false,
  onConfirm,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              danger
                ? 'bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400'
                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
            }`}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{title}</h3>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
              {description}
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`px-4 py-2 rounded-xl text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              danger
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

/* 2. Modal Adicionar Dispositivo */
interface AddHostModalProps {
  open: boolean;
  existingSections: string[];
  onAdd: (payload: { section: string; host: string; desc: string; ip?: string; mode: HostMode }) => Promise<boolean>;
  onClose: () => void;
}

export const AddHostModal: React.FC<AddHostModalProps> = ({
  open,
  existingSections,
  onAdd,
  onClose,
}) => {
  const [section, setSection] = useState(existingSections[0] || 'paineis');
  const [customSection, setCustomSection] = useState('');
  const [host, setHost] = useState('');
  const [desc, setDesc] = useState('');
  const [ip, setIp] = useState('');
  const [mode, setMode] = useState<HostMode>('sim');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const finalSection = section === '__new__' ? customSection.trim().toLowerCase() : section;
    if (!finalSection) {
      setError('Informe o nome da seção.');
      return;
    }
    if (!host.trim()) {
      setError('Informe o hostname ou identificador da máquina.');
      return;
    }
    setSubmitting(true);
    const ok = await onAdd({
      section: finalSection,
      host: host.trim().toUpperCase(),
      desc: desc.trim(),
      ip: ip.trim() || undefined,
      mode,
    });
    setSubmitting(false);
    if (!ok) {
      setError('Já existe um dispositivo com esse host nessa seção.');
      return;
    }
    setHost('');
    setDesc('');
    setIp('');
    setCustomSection('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Plus className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Adicionar Dispositivo ao Monitoramento
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Seção
              </label>
              <select
                value={section}
                onChange={(e) => setSection(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {existingSections.map((s) => (
                  <option key={s} value={s}>
                    {s.toUpperCase()}
                  </option>
                ))}
                <option value="__new__">+ Nova Seção...</option>
              </select>
            </div>

            {section === '__new__' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome da Nova Seção
                </label>
                <input
                  type="text"
                  value={customSection}
                  onChange={(e) => setCustomSection(e.target.value)}
                  placeholder="ex: impressoras"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Modo de Verificação
                </label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as HostMode)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="sim">Simulação de Rede Hospitalar</option>
                  <option value="real">Ping / TCP Real (IP alcançável)</option>
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Hostname *
              </label>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="ex: PAINEL-UTI-02"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Endereço IP (opcional)
              </label>
              <input
                type="text"
                value={ip}
                onChange={(e) => setIp(e.target.value)}
                placeholder="ex: 10.20.1.45"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Descrição / Localização
            </label>
            <input
              type="text"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="ex: Unidade de Terapia Intensiva · Ala Norte"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Salvando...' : 'Adicionar Dispositivo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 3. Modal Remoção em Lote (PEPSv5) */
interface BatchRemoveModalProps {
  open: boolean;
  sections: Record<string, HostRuntimeState[]>;
  onBatchRemove: (items: Array<{ section: string; host: string }>) => Promise<void>;
  onClose: () => void;
}

export const BatchRemoveModal: React.FC<BatchRemoveModalProps> = ({
  open,
  sections,
  onBatchRemove,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const result: Array<{ section: string; items: HostRuntimeState[] }> = [];
    for (const [sec, list] of Object.entries(sections)) {
      const filtered = list.filter(
        (i) => !q || i.host.toLowerCase().includes(q) || i.desc.toLowerCase().includes(q)
      );
      if (filtered.length > 0) result.push({ section: sec, items: filtered });
    }
    return result;
  }, [sections, query]);

  if (!open) return null;

  const toggleItem = (section: string, host: string) => {
    const key = `${section}::${host}`;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleConfirm = async () => {
    const items = Array.from(selected).map((key) => {
      const [section, host] = key.split('::');
      return { section, host };
    });
    if (items.length === 0) return;
    await onBatchRemove(items);
    setSelected(new Set());
    setQuery('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Trash2 className="h-5 w-5 text-red-600 dark:text-red-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Remover Dispositivos em Lote (JSON)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative mt-4">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar host ou descrição..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="mt-4 flex-1 overflow-y-auto space-y-4 pr-1">
          {filteredSections.map(({ section, items }) => (
            <div key={section}>
              <h4 className="text-xs font-bold text-blue-600 dark:text-blue-400 mb-2">
                {section.toUpperCase()} ({items.length})
              </h4>
              <div className="space-y-1.5">
                {items.map((item) => {
                  const key = `${section}::${item.host}`;
                  const checked = selected.has(key);
                  return (
                    <label
                      key={key}
                      className={`flex items-center gap-3 px-3 py-2 rounded-xl border cursor-pointer transition-colors ${
                        checked
                          ? 'border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleItem(section, item.host)}
                        className="h-4 w-4 rounded accent-red-600"
                      />
                      <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {item.host}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        — {item.desc}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {selected.size} selecionado(s)
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={selected.size === 0}
              onClick={handleConfirm}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-sm font-semibold text-white disabled:opacity-40 cursor-pointer"
            >
              Remover Selecionados ({selected.size})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* 4. Modal Acesso Remoto VNC */
interface VncModalProps {
  info: { host: string; target: string } | null;
  onClose: () => void;
}

export const VncModal: React.FC<VncModalProps> = ({ info, onClose }) => {
  const [copied, setCopied] = useState(false);
  if (!info) return null;

  const command = `vncviewer.exe ${info.target}`;

  const copyCmd = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Monitor className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Suporte Remoto UltraVNC
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Solicitação registrada no log de auditoria para <strong className="font-mono text-slate-900 dark:text-slate-100">{info.host}</strong>.
          </p>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5">
            <code className="font-mono text-xs text-slate-800 dark:text-slate-200 truncate">
              {command}
            </code>
            <button
              type="button"
              onClick={copyCmd}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <a
            href={`vnc://${info.target}`}
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            Abrir via Protocolo vnc://
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};

/* 5. Manual do Operador (Unificado) */
interface ManualModalProps {
  open: boolean;
  onClose: () => void;
}

export const ManualModal: React.FC<ManualModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Manual Operacional — Central PEPS &amp; Painéis
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 overflow-y-auto space-y-5 pr-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <section>
            <h4 className="font-bold text-slate-900 dark:text-slate-100">
              1. Monitoramento Unificado &amp; Prioridade Dinâmica
            </h4>
            <p className="mt-1">
              O sistema unifica os módulos <strong>Painéis</strong>, <strong>Totens</strong> e <strong>Estações PEPS</strong> em uma varredura automática a cada 30 segundos.
            </p>
            <ul className="mt-2 list-disc pl-5 space-y-1 text-xs">
              <li><strong>1 a 9 Falhas:</strong> O dispositivo sobe automaticamente para o topo da seção e recebe destaque pulsante em vermelho com cronômetro de queda.</li>
              <li><strong>10 Falhas:</strong> Um alerta sonoro é emitido, o monitoramento do host é pausado automaticamente e ele desce para o final da seção em âmbar.</li>
            </ul>
          </section>

          <section>
            <h4 className="font-bold text-slate-900 dark:text-slate-100">
              2. Controles Individuais por Dispositivo
            </h4>
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                <strong>[ Z ] Zerar / Pausar:</strong> Interrompe o monitoramento manual e limpa falhas pendentes.
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                <strong>[ A ] Ativar:</strong> Retoma o monitoramento imediato de um host pausado ou offline.
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                <strong>[ V ] VNC:</strong> Gera o comando UltraVNC Viewer e registra a abertura na auditoria.
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                <strong>[ R ] Reset:</strong> Dispara comando de reinicialização remota para a estação.
              </div>
            </div>
          </section>

          <section>
            <h4 className="font-bold text-slate-900 dark:text-slate-100">
              3. Reinício Automático a Cada 3 Horas &amp; Auditoria
            </h4>
            <p className="mt-1">
              O orquestrador interno executa a cada <strong>3 horas (10.800 segundos)</strong> uma parada controlada de todos os serviços e tarefas em execução, salva o estado de disponibilidade, reinicia todos os serviços logo em seguida e grava um registro detalhado no arquivo <code className="font-mono text-xs">historico_auditoria.log</code>.
            </p>
          </section>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};

/* 6. Modal Importação Separada de JSON (Painéis & Totens vs PEPS) */
interface ImportJsonModalProps {
  open: boolean;
  onImport: (group: ConfigGroup, payload: unknown) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

export const ImportJsonModal: React.FC<ImportJsonModalProps> = ({
  open,
  onImport,
  onClose,
}) => {
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const ptRef = React.useRef<HTMLInputElement | null>(null);
  const pepsRef = React.useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleFile = async (group: ConfigGroup, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const res = await onImport(group, parsed);
      if (res.ok) {
        setStatusMsg({
          type: 'ok',
          text: `Arquivo "${file.name}" importado em ${group === 'peps' ? 'Estações PEPS' : 'Painéis & Totens'} com sucesso.`,
        });
      } else {
        setStatusMsg({ type: 'err', text: res.error || 'Erro ao importar JSON.' });
      }
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: `Arquivo inválido: ${err instanceof Error ? err.message : 'erro de sintaxe JSON'}`,
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Upload className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Importar Arquivos JSON Separados
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Selecione o arquivo correspondente para atualizar apenas Painéis &amp; Totens ou apenas as estações PEPS, sem sobrescrever o outro grupo.
          </p>

          {/* Grupo 1: Painéis & Totens */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                1. Painéis &amp; Totens
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Formato esperado: <span className="font-mono">{`{"paineis": [...], "totens": [...]}`}</span>
              </div>
            </div>
            <input
              ref={ptRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleFile('paineis_totens', e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => ptRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Importar Painéis/Totens
            </button>
          </div>

          {/* Grupo 2: PEPS */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                2. Estações PEPS
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Formato esperado: <span className="font-mono">{`{"peps": [...]}`}</span> ou seções PEPS
              </div>
            </div>
            <input
              ref={pepsRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleFile('peps', e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => pepsRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Importar PEPS
            </button>
          </div>

          {statusMsg && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                statusMsg.type === 'ok'
                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                  : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300'
              }`}
            >
              {statusMsg.text}
            </div>
          )}
        </div>

        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
