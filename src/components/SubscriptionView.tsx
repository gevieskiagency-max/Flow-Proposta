import React from 'react';
import {
  AlertCircle,
  Check,
  CreditCard,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  DEFAULT_MONTHLY_GENERATION_LIMIT,
  formatCurrencyBRL,
  formatDateBR,
  getValidatedHttpsUrl,
  hasActiveCourtesy,
  OFFICIAL_CAKTO_CHECKOUT_URL,
  PLAN_STATUS_LABELS,
  PLAN_TIER_LABELS,
  SUBSCRIPTION_PRICE_BRL,
  type AppHealth,
  type UserAccount,
} from '../types/proposal';

interface SubscriptionViewProps {
  account: UserAccount | null;
  isSuperAdmin?: boolean;
  health: AppHealth | null;
  onRefreshHealth: () => Promise<void>;
}

export const SubscriptionView: React.FC<SubscriptionViewProps> = ({
  account,
  isSuperAdmin = false,
  health,
  onRefreshHealth,
}) => {
  const checkoutUrl = health
    ? getValidatedHttpsUrl(health.checkoutCaktoUrl)
    : getValidatedHttpsUrl(OFFICIAL_CAKTO_CHECKOUT_URL);
  const monthlyLimit =
    account?.generationLimit ??
    health?.monthlyGenerationLimit ??
    DEFAULT_MONTHLY_GENERATION_LIMIT;
  const used = account?.generationsUsed ?? 0;
  const remaining = Math.max(0, monthlyLimit - used);
  const statusInfo = account
    ? PLAN_STATUS_LABELS[account.planStatus]
    : PLAN_STATUS_LABELS.pendente_pagamento;
  const courtesyActive = hasActiveCourtesy(account);
  const canceledWithinPaidPeriod =
    account?.planStatus === 'cancelado' &&
    account.planExpiresAtMs > Date.now();
  const isActive =
    (account?.planStatus === 'ativo' &&
      (account.planExpiresAtMs === 0 || account.planExpiresAtMs > Date.now())) ||
    canceledWithinPaidPeriod;

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Configurações da Assinatura
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Gerencie seu plano mensal do Flow Propostas, acompanhe a franquia do ciclo atual e acesse a cobrança recorrente pela Cakto.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshHealth}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
        >
          <RefreshCw className="w-4 h-4" />
          Atualizar status
        </button>
      </div>

      {/* Resumo da Assinatura Única */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-6 pb-6 border-b border-slate-200">
          <div>
            <p className="text-xs font-medium text-blue-700">Plano Único · Software por Assinatura</p>
            <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
              {PLAN_TIER_LABELS.mensal}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Cobrança recorrente mensal via Cakto enquanto a assinatura permanecer ativa.
            </p>
          </div>

          <div className="text-left sm:text-right">
            <p className="font-mono-tabular text-2xl font-bold text-slate-900">
              {formatCurrencyBRL(SUBSCRIPTION_PRICE_BRL)}
              <span className="text-sm font-normal text-slate-500">/mês</span>
            </p>
            <p className={`text-sm font-semibold mt-1 ${statusInfo.colorClass}`}>
              {statusInfo.label}
            </p>
            {canceledWithinPaidPeriod && account?.planExpiresAtMs && (
              <p className="text-xs font-medium text-emerald-700 mt-1">
                Acesso mantido até {formatDateBR(new Date(account.planExpiresAtMs))}
              </p>
            )}
            {courtesyActive && (
              <p className="text-xs font-medium text-amber-700 mt-1">
                Cortesia de teste ativa{' '}
                {account?.courtesyExpiresAtMs
                  ? `até ${formatDateBR(new Date(account.courtesyExpiresAtMs))}`
                  : '(sem expiração definida)'}
              </p>
            )}
            {isSuperAdmin && (
              <p className="text-xs font-medium text-blue-700 mt-1">
                Privilégio SUPER_ADMIN — uso interno da ferramenta liberado sem assinatura Cakto
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-xs text-slate-500">Franquia do ciclo atual</p>
            <p className="font-mono-tabular text-xl font-bold text-slate-900 mt-1">
              {remaining} de {monthlyLimit}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {used} {used === 1 ? 'geração usada' : 'gerações usadas'} neste ciclo
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-xs text-slate-500">Renovação da franquia</p>
            <p className="text-sm font-semibold text-slate-900 mt-1">
              1x por ciclo pago confirmado
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Sem acúmulo de gerações não utilizadas
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-xs text-slate-500">Validade / Próxima renovação</p>
            <p className="font-mono-tabular text-sm font-semibold text-slate-900 mt-1">
              {account?.planExpiresAtMs && account.planExpiresAtMs > 0
                ? formatDateBR(new Date(account.planExpiresAtMs))
                : 'Aguardando ativação'}
            </p>
            <p className="text-xs text-slate-500 mt-1">Processador: Cakto</p>
          </div>
        </div>

        {/* Estado do Checkout Cakto */}
        <div className="pt-2">
          {checkoutUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">
                  {isActive ? 'Gerenciar ou renovar pela Cakto' : 'Ativar assinatura mensal pela Cakto'}
                </p>
                <p className="text-xs text-slate-600">
                  Utilize o mesmo e-mail desta conta ({account?.email}) ao finalizar a assinatura na Cakto para vinculação automática quando o webhook estiver ativo.
                </p>
              </div>
              <a
                href={checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
              >
                <CreditCard className="w-4 h-4" />
                {isActive ? 'Acessar checkout Cakto' : 'Assinar por R$ 97/mês'}
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          ) : (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-amber-950">
                  Checkout em configuração
                </p>
                <p className="text-xs text-amber-900 leading-relaxed">
                  A variável <code className="font-mono">CHECKOUT_CAKTO_URL</code> ainda está vazia no servidor. Enquanto o link oficial da Cakto não for definido, novos pagamentos online não são iniciados automaticamente e nenhum acesso é simulado.
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Regras de Cobrança Recorrente e Cancelamento */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
            <ShieldCheck className="w-4 h-4" />
            <span>Regras de Renovação e Franquia</span>
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            Como funciona a assinatura mensal
          </h3>
          <ul className="space-y-2 text-sm text-slate-600">
            <li className="flex items-start gap-2">
              <Check className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <span>Valor único de R$ 97,00/mês com renovação mensal automática pela Cakto.</span>
            </li>
            <li className="flex items-start gap-2">
              <Check className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <span>A geração com IA exige assinatura com status ativo validado no servidor.</span>
            </li>
            <li className="flex items-start gap-2">
              <Check className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <span>A franquia mensal de {monthlyLimit} gerações é renovada uma vez por ciclo pago confirmado, sem acúmulo entre meses.</span>
            </li>
          </ul>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <p className="text-xs font-medium text-slate-500">Cancelamento Transparente</p>
          <h3 className="text-base font-semibold text-slate-900">
            Procedimento para cancelar
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Você pode cancelar a renovação automática a qualquer momento diretamente na sua área de assinante da Cakto (usando o e-mail <span className="font-medium text-slate-900">{account?.email || 'da conta'}</span>) ou pelo canal de suporte da Flow Genius.
          </p>
          <p className="text-sm text-slate-600 leading-relaxed">
            Após o cancelamento, novas cobranças futuras são interrompidas e o acesso permanece disponível até o encerramento do ciclo já pago; suas propostas salvas podem ser exportadas a qualquer momento.
          </p>
        </div>
      </section>
    </div>
  );
};
