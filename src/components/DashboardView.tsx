import React, { useState } from 'react';
import {
  AlertCircle,
  Building2,
  Copy,
  Edit3,
  Eye,
  FilePlus2,
  FolderOpen,
  Trash2,
} from 'lucide-react';
import {
  formatCurrencyBRL,
  formatDateBR,
  getPlanBlockReason,
  hasActiveCourtesy,
  PLAN_STATUS_LABELS,
  PLAN_TIER_LABELS,
  STATUS_LABELS,
  type AppHealth,
  type CompanyProfile,
  type Proposal,
  type UserAccount,
} from '../types/proposal';

interface DashboardViewProps {
  account: UserAccount | null;
  isSuperAdmin?: boolean;
  companyProfile: CompanyProfile | null;
  proposals: Proposal[];
  health: AppHealth | null;
  loading: boolean;
  onCreateProposal: () => void;
  onOpenProposal: (id: string) => void;
  onDuplicateProposal: (proposal: Proposal) => Promise<void>;
  onDeleteProposal: (id: string) => Promise<void>;
  onNavigateHistory: () => void;
  onNavigateProfile: () => void;
  onNavigateSubscription: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  account,
  isSuperAdmin = false,
  companyProfile,
  proposals,
  health,
  loading,
  onCreateProposal,
  onOpenProposal,
  onDuplicateProposal,
  onDeleteProposal,
  onNavigateHistory,
  onNavigateProfile,
  onNavigateSubscription,
}) => {
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<Proposal | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const remainingGenerations = account
    ? Math.max(0, account.generationLimit - account.generationsUsed)
    : 0;
  const planBlockReason = account ? getPlanBlockReason(account, isSuperAdmin) : null;

  const totalVolumeBRL = proposals.reduce((acc, p) => acc + (p.input.priceBRL || 0), 0);
  const sentOrApprovedCount = proposals.filter(
    (p) => p.status === 'enviada' || p.status === 'aprovada'
  ).length;
  const recentProposals = proposals.slice(0, 5);

  const handleDuplicate = async (proposal: Proposal) => {
    setBusyId(proposal.id);
    try {
      await onDuplicateProposal(proposal);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTarget) return;
    setBusyId(confirmDeleteTarget.id);
    try {
      await onDeleteProposal(confirmDeleteTarget.id);
      setConfirmDeleteTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* Cabeçalho e CTA principal */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Painel Comercial
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {companyProfile?.companyName
              ? `Operação configurada para ${companyProfile.companyName}`
              : 'Configure o perfil da sua empresa para preencher novas propostas automaticamente.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateProposal}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
        >
          <FilePlus2 className="w-4 h-4" />
          Nova proposta
        </button>
      </div>

      {/* Estado Real da Assinatura (R$ 97,00/mês via Cakto) */}
      {account && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-slate-500">Assinatura:</span>
              <span className="font-semibold text-slate-900">
                {PLAN_TIER_LABELS[account.planTier]}
              </span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${PLAN_STATUS_LABELS[account.planStatus].colorClass}`}>
                {PLAN_STATUS_LABELS[account.planStatus].label}
              </span>
              {hasActiveCourtesy(account) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-amber-700">
                    Cortesia de teste ativa
                    {account.courtesyExpiresAtMs
                      ? ` até ${formatDateBR(new Date(account.courtesyExpiresAtMs))}`
                      : ''}
                  </span>
                </>
              )}
              {account.planExpiresAtMs > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-600 font-mono-tabular">
                    Ciclo até {formatDateBR(new Date(account.planExpiresAtMs))}
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {account.planStatus === 'cancelado' && account.planExpiresAtMs > Date.now()
                ? `Renovação automática cancelada. Seu acesso permanece liberado até ${formatDateBR(
                    new Date(account.planExpiresAtMs)
                  )}, respeitando o período já pago.`
                : health?.checkoutCaktoUrl
                ? 'Cobrança recorrente processada pela Cakto. A franquia mensal é renovada uma vez por ciclo confirmado, sem acúmulo.'
                : 'Checkout Cakto em configuração (CHECKOUT_CAKTO_URL vazia). A geração com IA só é liberada para assinaturas com status ativo no servidor.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {planBlockReason && (
              <div className="flex items-center gap-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 max-w-md">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>{planBlockReason}</span>
              </div>
            )}
            <button
              type="button"
              onClick={onNavigateSubscription}
              className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
            >
              Configurar assinatura
            </button>
          </div>
        </div>
      )}

      {/* KPIs principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total de propostas</p>
          <p className="font-mono-tabular text-3xl font-bold text-slate-900 mt-2">
            {loading ? '—' : proposals.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">Armazenadas na sua conta</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Saldo de gerações IA</p>
          <p className="font-mono-tabular text-3xl font-bold text-slate-900 mt-2">
            {account ? remainingGenerations : '—'}
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
            {account
              ? `${account.generationsUsed} usadas de ${account.generationLimit}`
              : 'Carregando cota'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Enviadas ou aprovadas</p>
          <p className="font-mono-tabular text-3xl font-bold text-slate-900 mt-2">
            {loading ? '—' : sentOrApprovedCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">Em negociação ou fechadas</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Volume total orçado</p>
          <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-2 truncate">
            {loading ? '—' : formatCurrencyBRL(totalVolumeBRL)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Soma das propostas ativas</p>
        </div>
      </div>

      {/* Atalhos Rápidos */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={onCreateProposal}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-blue-700 transition-colors"
        >
          <FilePlus2 className="w-5 h-5 text-blue-700 mb-3" />
          <p className="text-sm font-semibold text-slate-900">Criar proposta com IA</p>
          <p className="text-xs text-slate-600 mt-1">
            Assistente guiado para escopo, valor e mensagens de WhatsApp.
          </p>
        </button>

        <button
          type="button"
          onClick={onNavigateHistory}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-blue-700 transition-colors"
        >
          <FolderOpen className="w-5 h-5 text-blue-700 mb-3" />
          <p className="text-sm font-semibold text-slate-900">Histórico completo</p>
          <p className="text-xs text-slate-600 mt-1">
            Filtre por status, duplique modelos e acompanhe clientes.
          </p>
        </button>

        <button
          type="button"
          onClick={onNavigateProfile}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-blue-700 transition-colors"
        >
          <Building2 className="w-5 h-5 text-blue-700 mb-3" />
          <p className="text-sm font-semibold text-slate-900">Perfil da empresa e LGPD</p>
          <p className="text-xs text-slate-600 mt-1">
            Defina padrões comerciais, exporte dados ou gerencie sua conta.
          </p>
        </button>
      </div>

      {/* Propostas Recentes */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">Propostas Recentes</h2>
          {proposals.length > 0 && (
            <button
              type="button"
              onClick={onNavigateHistory}
              className="text-xs font-medium text-blue-700 hover:text-blue-800"
            >
              Ver todas ({proposals.length})
            </button>
          )}
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : recentProposals.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-base font-semibold text-slate-900">
              Nenhuma proposta criada ainda
            </p>
            <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
              Inicie sua primeira proposta comercial informando o cliente, entregáveis e investimento.
            </p>
            <button
              type="button"
              onClick={onCreateProposal}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
            >
              <FilePlus2 className="w-4 h-4" />
              Criar primeira proposta
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {recentProposals.map((prop) => (
              <div
                key={prop.id}
                className="px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onOpenProposal(prop.id)}
                    className="text-left text-sm font-semibold text-slate-900 hover:text-blue-700 truncate block max-w-full"
                  >
                    {prop.input.serviceName}
                  </button>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                    <span>{prop.input.clientName}</span>
                    {prop.input.clientCompany && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{prop.input.clientCompany}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className={STATUS_LABELS[prop.status].colorClass}>
                      {STATUS_LABELS[prop.status].label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateBR(prop.updatedAt || prop.createdAt)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <span className="font-mono-tabular text-sm font-semibold text-slate-900">
                    {formatCurrencyBRL(prop.input.priceBRL)}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onOpenProposal(prop.id)}
                      title="Abrir e editar"
                      className="p-2 text-slate-500 hover:text-blue-700 rounded-lg hover:bg-slate-100"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenProposal(prop.id)}
                      title="Editar proposta"
                      className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === prop.id}
                      onClick={() => handleDuplicate(prop)}
                      title="Duplicar proposta"
                      className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 disabled:opacity-40"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === prop.id}
                      onClick={() => setConfirmDeleteTarget(prop)}
                      title="Excluir proposta"
                      className="p-2 text-slate-500 hover:text-red-700 rounded-lg hover:bg-slate-100 disabled:opacity-40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmação de Exclusão */}
      {confirmDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-lg font-semibold text-slate-900">Excluir proposta?</h3>
            <p className="text-sm text-slate-600 mt-2">
              A proposta <span className="font-semibold">{confirmDeleteTarget.input.serviceName}</span> para{' '}
              <span className="font-semibold">{confirmDeleteTarget.input.clientName}</span> será removida permanentemente.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyId === confirmDeleteTarget.id}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50"
              >
                Excluir definitivamente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
