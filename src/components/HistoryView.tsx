import React, { useMemo, useState } from 'react';
import { Copy, Edit3, Eye, FilePlus2, Search, Trash2 } from 'lucide-react';
import {
  formatCurrencyBRL,
  formatDateBR,
  STATUS_LABELS,
  type Proposal,
  type ProposalStatus,
} from '../types/proposal';

interface HistoryViewProps {
  proposals: Proposal[];
  loading: boolean;
  onCreateProposal: () => void;
  onOpenProposal: (id: string) => void;
  onDuplicateProposal: (proposal: Proposal) => Promise<void>;
  onDeleteProposal: (id: string) => Promise<void>;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  proposals,
  loading,
  onCreateProposal,
  onOpenProposal,
  onDuplicateProposal,
  onDeleteProposal,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProposalStatus>('all');
  const [confirmDelete, setConfirmDelete] = useState<Proposal | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return proposals.filter((p) => {
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        p.input.serviceName.toLowerCase().includes(q) ||
        p.input.clientName.toLowerCase().includes(q) ||
        (p.input.clientCompany || '').toLowerCase().includes(q)
      );
    });
  }, [proposals, searchTerm, statusFilter]);

  const handleDuplicate = async (proposal: Proposal) => {
    setBusyId(proposal.id);
    try {
      await onDuplicateProposal(proposal);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    try {
      await onDeleteProposal(confirmDelete.id);
      setConfirmDelete(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Histórico de Propostas
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Gerencie suas propostas salvas com isolamento total por usuário.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateProposal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
        >
          <FilePlus2 className="w-4 h-4" />
          Nova proposta
        </button>
      </div>

      {/* Filtros e Busca */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por serviço, cliente ou empresa..."
            className="w-full pl-10 pr-4 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Todas
          </button>
          {(Object.keys(STATUS_LABELS) as ProposalStatus[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {STATUS_LABELS[st].label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabela / Lista */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-base font-semibold text-slate-900">
              {proposals.length === 0
                ? 'Nenhuma proposta cadastrada'
                : 'Nenhuma proposta encontrada com os filtros atuais'}
            </p>
            <p className="text-sm text-slate-600 mt-1">
              {proposals.length === 0
                ? 'Crie sua primeira proposta comercial para começar a montar seu histórico.'
                : 'Altere a busca ou selecione outro status acima.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Serviço / Cliente</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Atualização</th>
                  <th className="py-3 px-4 text-right">Valor</th>
                  <th className="py-3 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((prop) => (
                  <tr key={prop.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-5 max-w-xs">
                      <button
                        type="button"
                        onClick={() => onOpenProposal(prop.id)}
                        className="font-semibold text-slate-900 hover:text-blue-700 text-left block truncate max-w-full"
                      >
                        {prop.input.serviceName}
                      </button>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {prop.input.clientName}
                        {prop.input.clientCompany ? ` · ${prop.input.clientCompany}` : ''}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={`text-xs font-medium ${STATUS_LABELS[prop.status].colorClass}`}>
                        {STATUS_LABELS[prop.status].label}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap font-mono-tabular">
                      {formatDateBR(prop.updatedAt || prop.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                      {formatCurrencyBRL(prop.input.priceBRL)}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenProposal(prop.id)}
                          title="Abrir documento"
                          className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md hover:bg-slate-100"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenProposal(prop.id)}
                          title="Editar"
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === prop.id}
                          onClick={() => handleDuplicate(prop)}
                          title="Duplicar"
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 disabled:opacity-40"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === prop.id}
                          onClick={() => setConfirmDelete(prop)}
                          title="Excluir"
                          className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-slate-100 disabled:opacity-40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Confirmação de Exclusão */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-lg font-semibold text-slate-900">Confirmar exclusão</h3>
            <p className="text-sm text-slate-600 mt-2">
              Deseja excluir permanentemente a proposta <span className="font-semibold">{confirmDelete.input.serviceName}</span>?
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
