import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Ban,
  Check,
  Copy,
  CreditCard,
  Eye,
  FileText,
  Gift,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Plug,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  PLAN_STATUS_LABELS,
  type AdminOverviewResponse,
  type AdminUserDetailResponse,
  type AdminUserSummary,
  type AppHealth,
  type CaktoEventRecord,
  type CaktoReconcileResult,
} from '../types/proposal';
import {
  adminBlockUser,
  adminGrantCredits,
  adminReconcilePayments,
  adminReprocessCaktoEvent,
  adminResendInvite,
  adminRunCaktoDiagnostics,
  adminSaveSettings,
  adminUpdateCourtesy,
  fetchAdminOverview,
  fetchAdminUserDetail,
} from '../services/firestoreService';

export type AdminTab =
  | 'overview'
  | 'users'
  | 'subscriptions'
  | 'payments'
  | 'credits'
  | 'integrations'
  | 'audit'
  | 'settings';

export const ADMIN_TAB_PATHS: Record<AdminTab, string> = {
  overview: '/admin',
  users: '/admin/users',
  subscriptions: '/admin/subscriptions',
  payments: '/admin/payments',
  credits: '/admin/credits',
  integrations: '/admin/integrations',
  audit: '/admin/logs',
  settings: '/admin/settings',
};

interface AdminViewProps {
  user: User | null;
  isAdmin: boolean;
  activeTab: AdminTab;
  onNavigateTab: (tab: AdminTab) => void;
  health: AppHealth | null;
  onRefreshHealth: () => Promise<void>;
  onBackToApp: () => void;
  onLogout: () => Promise<void> | void;
}

const ADMIN_MENU: Array<{
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Visão Geral', icon: LayoutDashboard },
  { id: 'users', label: 'Usuários', icon: Users },
  { id: 'subscriptions', label: 'Assinaturas', icon: ShieldCheck },
  { id: 'payments', label: 'Pagamentos', icon: CreditCard },
  { id: 'credits', label: 'Créditos de IA', icon: Sparkles },
  { id: 'integrations', label: 'Integrações', icon: Plug },
  { id: 'audit', label: 'Logs & Auditoria', icon: Activity },
  { id: 'settings', label: 'Configurações', icon: Settings },
];

export const AdminView: React.FC<AdminViewProps> = ({
  user,
  isAdmin,
  activeTab,
  onNavigateTab,
  health,
  onRefreshHealth,
  onBackToApp,
  onLogout,
}) => {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [accountFilter, setAccountFilter] = useState<'all' | 'ativo' | 'bloqueado'>('all');

  // Selected user drawer & action forms
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [userDetail, setUserDetail] = useState<AdminUserDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // Action states inside drawer / modals
  const [blockReason, setBlockReason] = useState('');
  const [creditAmount, setCreditAmount] = useState(10);
  const [creditReason, setCreditReason] = useState('');
  const [courtesyDays, setCourtesyDays] = useState(7);
  const [courtesyLimit, setCourtesyLimit] = useState(15);
  const [courtesyReason, setCourtesyReason] = useState('');

  // Quick credit grant tab state
  const [quickCreditUid, setQuickCreditUid] = useState('');
  const [quickCreditAmount, setQuickCreditAmount] = useState(20);
  const [quickCreditReason, setQuickCreditReason] = useState('');

  // Settings state
  const [settingsForm, setSettingsForm] = useState({
    defaultGenerationLimit: 50,
    maintenanceNotice: '',
    allowNewRegistrations: true,
    caktoProductId: '',
    caktoOfferId: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  // Cakto diagnostics, reprocess & reconciliation state
  const [diagBusy, setDiagBusy] = useState(false);
  const [diagResult, setDiagResult] = useState<{
    checkedAtMs: number;
    webhookUrl: string;
    checkoutUrlConfigured: boolean;
    caktoWebhookConfigured: boolean;
    serviceAccountConfigured: boolean;
    emailServiceConfigured: boolean;
    totalEventsReceived: number;
    failedEventsCount: number;
    lastEventStatus: string;
  } | null>(null);
  const [reconcileBusy, setReconcileBusy] = useState(false);
  const [reconcileResult, setReconcileResult] = useState<CaktoReconcileResult | null>(null);
  const [reprocessBusyId, setReprocessBusyId] = useState<string | null>(null);
  const [inspectedEvent, setInspectedEvent] = useState<CaktoEventRecord | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone?: 'orange' | 'red';
    onConfirm: () => Promise<void>;
  } | null>(null);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const loadOverview = useCallback(async () => {
    if (!user || !isAdmin) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchAdminOverview(user);
      setOverview(data);
      setSettingsForm(data.settings);
      if (!quickCreditUid && data.users.length > 0) {
        setQuickCreditUid(data.users[0].uid);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao carregar dados do painel administrativo.'
      );
    } finally {
      setLoading(false);
    }
  }, [user, isAdmin, quickCreditUid]);

  const loadUserDetail = useCallback(
    async (uid: string) => {
      if (!user || !isAdmin) return;
      setSelectedUid(uid);
      setDetailLoading(true);
      setErrorMsg(null);
      try {
        const detail = await fetchAdminUserDetail(user, uid);
        setUserDetail(detail);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Falha ao carregar detalhes do cliente.'
        );
      } finally {
        setDetailLoading(false);
      }
    },
    [user, isAdmin]
  );

  useEffect(() => {
    if (isAdmin && user) {
      loadOverview();
    } else {
      setLoading(false);
    }
  }, [isAdmin, user, loadOverview]);

  const filteredUsers = useMemo(() => {
    const list = overview?.users || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((u) => {
      if (accountFilter !== 'all' && u.accountStatus !== accountFilter) return false;
      if (statusFilter === 'cortesia') {
        const hasCourtesy =
          u.courtesyActive &&
          (u.courtesyExpiresAtMs === 0 || u.courtesyExpiresAtMs > Date.now());
        if (!hasCourtesy) return false;
      } else if (statusFilter !== 'all' && u.planStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q) ||
        u.caktoSubscriptionId.toLowerCase().includes(q)
      );
    });
  }, [overview, searchQuery, statusFilter, accountFilter]);

  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen bg-[#080808] text-[#F5F5F5] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-[#171719] border border-red-500/30 rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6 text-red-400" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#F5F5F5]">
            Acesso negado à área administrativa
          </h1>
          <p className="text-sm text-[#A9ABB3] leading-relaxed">
            A rota <code className="font-mono text-[#FF8A30]">/admin</code> é exclusiva para administradores autorizados pelo backend. Contas comuns de assinante têm acesso restrito à ferramenta.
          </p>
          <button
            type="button"
            onClick={onBackToApp}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar ao meu painel
          </button>
        </div>
      </div>
    );
  }

  const handleBlockToggle = (target: AdminUserSummary, block: boolean) => {
    if (!user) return;
    if (block && blockReason.trim().length < 3) {
      setErrorMsg('Informe o motivo do bloqueio (mínimo 3 caracteres).');
      return;
    }
    setPendingConfirm({
      title: block ? 'Confirmar bloqueio de conta' : 'Confirmar desbloqueio de conta',
      message: block
        ? `Bloquear o acesso de ${target.email}? A ação será registrada na auditoria e impedirá o uso do sistema.`
        : `Restaurar o acesso de ${target.email}?`,
      confirmLabel: block ? 'Bloquear usuário' : 'Desbloquear usuário',
      tone: block ? 'red' : 'orange',
      onConfirm: async () => {
        setActionBusy(true);
        setErrorMsg(null);
        try {
          await adminBlockUser(user, target.uid, block, blockReason.trim() || 'Desbloqueio manual');
          setBlockReason('');
          showToast(block ? 'Usuário bloqueado e registrado em auditoria.' : 'Usuário desbloqueado.');
          await Promise.all([loadOverview(), loadUserDetail(target.uid)]);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Erro ao atualizar bloqueio.');
        } finally {
          setActionBusy(false);
        }
      },
    });
  };

  const handleGrantCredits = (
    targetUid: string,
    amount: number,
    reason: string,
    resetForm?: () => void
  ) => {
    if (!user) return;
    if (!Number.isFinite(amount) || amount === 0) {
      setErrorMsg('Informe uma quantidade válida de créditos.');
      return;
    }
    if (reason.trim().length < 3) {
      setErrorMsg('Informe a justificativa da concessão.');
      return;
    }
    setPendingConfirm({
      title: 'Confirmar ajuste de créditos de IA',
      message: `Aplicar ${amount > 0 ? `+${amount}` : amount} créditos na franquia de gerações deste usuário? Motivo: "${reason.trim()}".`,
      confirmLabel: 'Confirmar ajuste',
      tone: 'orange',
      onConfirm: async () => {
        setActionBusy(true);
        setErrorMsg(null);
        try {
          await adminGrantCredits(user, targetUid, amount, reason.trim());
          if (resetForm) resetForm();
          showToast('Créditos de IA atualizados e registrados no histórico.');
          await Promise.all([
            loadOverview(),
            selectedUid === targetUid ? loadUserDetail(targetUid) : Promise.resolve(),
          ]);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Erro ao conceder créditos.');
        } finally {
          setActionBusy(false);
        }
      },
    });
  };

  const handleCourtesy = (
    target: AdminUserSummary,
    action: 'grant' | 'revoke'
  ) => {
    if (!user) return;
    if (courtesyReason.trim().length < 3) {
      setErrorMsg('Informe o motivo da concessão ou revogação da cortesia.');
      return;
    }
    setPendingConfirm({
      title: action === 'grant' ? 'Ativar acesso cortesia de teste' : 'Revogar acesso cortesia',
      message:
        action === 'grant'
          ? `Liberar acesso cortesia de teste por ${courtesyDays} dias para ${target.email}? O status financeiro da Cakto permanecerá separado e inalterado.`
          : `Revogar imediatamente o acesso cortesia de teste de ${target.email}?`,
      confirmLabel: action === 'grant' ? 'Ativar cortesia' : 'Revogar cortesia',
      tone: action === 'grant' ? 'orange' : 'red',
      onConfirm: async () => {
        setActionBusy(true);
        setErrorMsg(null);
        try {
          await adminUpdateCourtesy(user, target.uid, {
            action,
            durationDays: courtesyDays,
            generationLimit: courtesyLimit,
            reason: courtesyReason.trim(),
          });
          setCourtesyReason('');
          showToast(
            action === 'grant'
              ? 'Acesso cortesia de teste ativado (status Cakto preservado).'
              : 'Acesso cortesia de teste revogado.'
          );
          await Promise.all([loadOverview(), loadUserDetail(target.uid)]);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Erro ao gerenciar acesso cortesia.');
        } finally {
          setActionBusy(false);
        }
      },
    });
  };

  const handleResendInvite = (target: AdminUserSummary) => {
    if (!user) return;
    setPendingConfirm({
      title: 'Reenviar convite de ativação',
      message: `Enviar e-mail de ativação/definição de senha para ${target.email}? Se o provedor transacional não estiver configurado, o registro da falha será gravado em auditoria.`,
      confirmLabel: 'Enviar convite',
      tone: 'orange',
      onConfirm: async () => {
        setActionBusy(true);
        setErrorMsg(null);
        try {
          const res = await adminResendInvite(user, target.uid);
          showToast(res.message);
          await Promise.all([loadOverview(), loadUserDetail(target.uid)]);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Falha ao enviar convite.');
          await Promise.all([loadOverview(), loadUserDetail(target.uid)]);
        } finally {
          setActionBusy(false);
        }
      },
    });
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingSettings(true);
    setErrorMsg(null);
    try {
      await adminSaveSettings(user, settingsForm);
      showToast('Configurações globais e identificadores Cakto salvos.');
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRunDiagnostics = async () => {
    if (!user) return;
    setDiagBusy(true);
    setErrorMsg(null);
    try {
      const res = await adminRunCaktoDiagnostics(user);
      setDiagResult(res);
      showToast('Diagnóstico Cakto atualizado.');
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao consultar diagnósticos.');
    } finally {
      setDiagBusy(false);
    }
  };

  const handleRunReconciliation = async () => {
    if (!user) return;
    setReconcileBusy(true);
    setErrorMsg(null);
    try {
      const res = await adminReconcilePayments(user);
      setReconcileResult(res);
      showToast(res.summary);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao executar reconciliação.');
    } finally {
      setReconcileBusy(false);
    }
  };

  const handleReprocessEvent = (ev: CaktoEventRecord) => {
    if (!user) return;
    setPendingConfirm({
      title: 'Reprocessar evento Cakto',
      message: `Reprocessar o evento "${ev.eventType}" para ${ev.customerEmail || 'assinante'}? Isso reavaliará o payload salvo e atualizará o acesso caso válido.`,
      confirmLabel: 'Reprocessar evento',
      tone: 'orange',
      onConfirm: async () => {
        setReprocessBusyId(ev.id);
        setErrorMsg(null);
        try {
          await adminReprocessCaktoEvent(user, ev.id);
          showToast(`Evento ${ev.eventType} reprocessado com sucesso.`);
          await loadOverview();
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Falha ao reprocessar evento.');
        } finally {
          setReprocessBusyId(null);
        }
      },
    });
  };

  const renderActivationBadge = (u: AdminUserSummary) => {
    if (u.accountActivated || u.inviteStatus === 'activated') {
      return (
        <span className="inline-flex px-2 py-0.5 text-[10px] font-medium rounded border text-emerald-400 border-emerald-500/30 bg-emerald-500/10">
          Conta ativada
        </span>
      );
    }
    if (u.inviteStatus === 'sent') {
      return (
        <span className="inline-flex px-2 py-0.5 text-[10px] font-medium rounded border text-[#FF8A30] border-[#FF6200]/40 bg-[#FF6200]/10">
          Convite enviado
        </span>
      );
    }
    if (u.inviteStatus === 'failed' || u.inviteStatus === 'unconfigured') {
      return (
        <span className="inline-flex px-2 py-0.5 text-[10px] font-medium rounded border text-red-300 border-red-500/30 bg-red-500/10">
          {u.inviteStatus === 'unconfigured' ? 'E-mail pendente config.' : 'Falha no envio'}
        </span>
      );
    }
    return (
      <span className="inline-flex px-2 py-0.5 text-[10px] font-medium rounded border text-[#A9ABB3] border-white/15 bg-white/5">
        Aguardando ativação
      </span>
    );
  };

  const renderPlanBadge = (u: AdminUserSummary) => {
    const info = PLAN_STATUS_LABELS[u.planStatus] || PLAN_STATUS_LABELS.pendente_pagamento;
    const isCourtesy =
      u.courtesyActive && (u.courtesyExpiresAtMs === 0 || u.courtesyExpiresAtMs > Date.now());
    const toneClass =
      u.planStatus === 'ativo'
        ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
        : u.planStatus === 'pendente_pagamento'
        ? 'text-amber-300 border-amber-500/30 bg-amber-500/10'
        : 'text-red-300 border-red-500/30 bg-red-500/10';

    return (
      <div className="flex flex-col items-start gap-1">
        <span className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded border ${toneClass}`}>
          {info.label}
        </span>
        {isCourtesy && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border border-[#FF6200]/40 bg-[#FF6200]/15 text-[#FF8A30]">
            Cortesia de teste
          </span>
        )}
      </div>
    );
  };

  const metrics = overview?.metrics;
  const integrations = overview?.integrations;
  const webhookPublicUrl = integrations?.webhookUrl || '/api/webhooks/cakto';

  return (
    <div className="min-h-screen bg-[#080808] text-[#F5F5F5] flex flex-col lg:flex-row">
      {/* Sidebar Administrativa Exclusiva */}
      <aside className="lg:w-64 lg:fixed lg:inset-y-0 bg-[#171719] border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col z-30">
        <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <svg
              width="28"
              height="28"
              viewBox="0 0 36 36"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="36" height="36" rx="8" fill="#080808" stroke="#FF6200" strokeOpacity="0.5" />
              <path d="M10 11H26V15H14.5V17.5H23V21.5H14.5V26H10V11Z" fill="#FF6200" />
            </svg>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold tracking-tight text-[#F5F5F5] truncate">
                Flow Propostas
              </p>
              <p className="text-[11px] font-medium text-[#FF8A30] truncate">
                Flow Genius Admin
              </p>
            </div>
          </div>
          <span className="px-2 py-0.5 text-[10px] font-mono font-semibold bg-[#FF6200] text-[#080808] rounded shrink-0">
            SUPER
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-y-auto">
          {ADMIN_MENU.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigateTab(item.id)}
                className={`flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#FF6200] text-[#080808] font-semibold'
                    : 'text-[#A9ABB3] hover:text-[#F5F5F5] hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <div className="text-xs text-[#A9ABB3]">
            <p className="font-medium text-[#F5F5F5] truncate">{user.email}</p>
            <p className="mt-0.5 font-mono text-[11px] text-[#FF8A30]">Claim SUPER_ADMIN ativa</p>
          </div>
          <button
            type="button"
            onClick={onBackToApp}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#F5F5F5] bg-[#080808] border border-white/15 hover:border-[#FF6200]/50 rounded-lg transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Testar ferramenta
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-red-300 bg-[#080808] border border-red-500/20 hover:border-red-500/50 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair da sessão admin
          </button>
        </div>
      </aside>

      {/* Conteúdo Principal */}
      <main className="flex-1 lg:pl-64">
        {/* Top Bar Admin */}
        <header className="sticky top-0 z-20 bg-[#080808]/90 backdrop-blur-md border-b border-white/10 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#A9ABB3]">
              {ADMIN_TAB_PATHS[activeTab]} <span className="mx-1.5 text-white/25">·</span>
              <span className="text-[#FF8A30] font-sans font-medium">
                {ADMIN_MENU.find((m) => m.id === activeTab)?.label}
              </span>
            </p>
            <h1 className="font-display text-lg sm:text-xl font-bold text-[#F5F5F5] mt-0.5">
              Painel Administrativo Privado
            </h1>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={async () => {
              await onRefreshHealth();
              await loadOverview();
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-[#F5F5F5] bg-[#171719] border border-white/15 hover:border-[#FF6200]/50 rounded-lg transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#FF6200]' : ''}`} />
            Atualizar dados reais
          </button>
        </header>

        <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-6">
          {errorMsg && (
            <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl flex items-start gap-3 text-sm text-red-200">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span className="flex-1">{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-red-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {feedback && (
            <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center gap-3 text-sm text-emerald-200">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* TAB 1: VISÃO GERAL */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Métricas Reais */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-[#171719] border border-white/10 rounded-xl p-5">
                  <p className="text-xs text-[#A9ABB3]">Total de usuários</p>
                  <p className="font-display text-3xl font-bold text-[#F5F5F5] mt-2 tabular-nums">
                    {loading ? '—' : metrics?.totalUsers ?? 0}
                  </p>
                  <p className="text-xs text-[#A9ABB3] mt-1">
                    Cortesias ativas: {metrics?.courtesyUsers ?? 0}
                  </p>
                </div>

                <div className="bg-[#171719] border border-white/10 rounded-xl p-5">
                  <p className="text-xs text-[#A9ABB3]">Assinantes ativos (pagos)</p>
                  <p className="font-display text-3xl font-bold text-emerald-400 mt-2 tabular-nums">
                    {loading ? '—' : metrics?.activeSubscribers ?? 0}
                  </p>
                  <p className="text-xs text-[#A9ABB3] mt-1">
                    Novas (30d): {metrics?.newSubscriptions30d ?? 0}
                  </p>
                </div>

                <div className="bg-[#171719] border border-white/10 rounded-xl p-5">
                  <p className="text-xs text-[#A9ABB3]">Pendentes / Canceladas / Inadimplentes</p>
                  <div className="flex items-baseline gap-3 mt-2 font-display text-xl font-bold tabular-nums">
                    <span className="text-amber-300" title="Pendentes">
                      {loading ? '—' : metrics?.pendingSubscriptions ?? 0} pend.
                    </span>
                    <span className="text-white/20">/</span>
                    <span className="text-red-300" title="Canceladas/Reembolso">
                      {loading ? '—' : metrics?.canceledSubscriptions ?? 0} canc.
                    </span>
                    <span className="text-white/20">/</span>
                    <span className="text-red-400" title="Inadimplentes">
                      {loading ? '—' : metrics?.delinquentSubscriptions ?? 0} inad.
                    </span>
                  </div>
                  <p className="text-xs text-[#A9ABB3] mt-1">
                    Estados financeiros sincronizados
                  </p>
                </div>

                <div className="bg-[#171719] border border-[#FF6200]/35 rounded-xl p-5">
                  <p className="text-xs text-[#A9ABB3]">Receita mensal recorrente estimada</p>
                  {loading ? (
                    <p className="font-display text-2xl font-bold text-[#F5F5F5] mt-2">—</p>
                  ) : metrics?.mrrStatus === 'cakto_connected' && metrics.estimatedMRR !== null ? (
                    <>
                      <p className="font-display text-3xl font-bold text-[#FF8A30] mt-2 tabular-nums">
                        {formatCurrencyBRL(metrics.estimatedMRR)}
                      </p>
                      <p className="text-xs text-[#A9ABB3] mt-1">
                        {metrics.activeSubscribers} assinantes × R$ 97,00
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-display text-xl font-bold text-amber-300 mt-2">
                        Integração pendente
                      </p>
                      <p className="text-xs text-[#A9ABB3] mt-1">
                        Conecte Cakto para apurar MRR real
                      </p>
                    </>
                  )}
                </div>
              </div>

              {/* Indicadores Secundários Reais: Consumo de IA, Ativações Pendentes & Falhas de Integração */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-[#171719] border border-white/10 rounded-xl p-5">
                  <p className="text-xs text-[#A9ABB3]">Consumo total de gerações de IA</p>
                  <p className="font-display text-2xl font-bold text-[#F5F5F5] mt-2 tabular-nums">
                    {loading ? '—' : metrics?.totalGenerationsUsed ?? 0}
                  </p>
                  <p className="text-xs text-[#A9ABB3] mt-1">
                    Propostas geradas nos ciclos ativos
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigateTab('users')}
                  className="text-left bg-[#171719] border border-white/10 hover:border-[#FF6200]/40 rounded-xl p-5 transition-colors"
                >
                  <p className="text-xs text-[#A9ABB3]">Pendentes de ativação</p>
                  <p
                    className={`font-display text-2xl font-bold mt-2 tabular-nums ${
                      (metrics?.pendingActivationsCount ?? 0) > 0 ? 'text-amber-300' : 'text-emerald-400'
                    }`}
                  >
                    {loading ? '—' : metrics?.pendingActivationsCount ?? 0}
                  </p>
                  <p className="text-xs text-[#A9ABB3] mt-1">
                    Compradores aguardando definir senha
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigateTab('integrations')}
                  className="text-left bg-[#171719] border border-white/10 hover:border-[#FF6200]/40 rounded-xl p-5 transition-colors"
                >
                  <p className="text-xs text-[#A9ABB3]">Falhas de integração (Webhooks / E-mail)</p>
                  <p
                    className={`font-display text-2xl font-bold mt-2 tabular-nums ${
                      (metrics?.integrationFailuresCount ?? 0) > 0 ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    {loading ? '—' : metrics?.integrationFailuresCount ?? 0}
                  </p>
                  <p className="text-xs text-[#A9ABB3] mt-1">
                    Eventos rejeitados/não processados e erros SMTP/Resend
                  </p>
                </button>
              </div>

              {/* Status das Integrações & Consumo de IA */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-[#171719] border border-white/10 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-[#F5F5F5]">
                      Consumo de Gerações por Cliente
                    </h2>
                    <span className="text-xs font-mono text-[#A9ABB3] tabular-nums">
                      Total usado: {metrics?.totalGenerationsUsed ?? 0}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-white/10 text-xs text-[#A9ABB3]">
                          <th className="py-3 px-4">Cliente</th>
                          <th className="py-3 px-3">Acesso</th>
                          <th className="py-3 px-3 text-right">Propostas</th>
                          <th className="py-3 px-4 text-right">Consumo IA</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {(overview?.users || [])
                          .slice()
                          .sort((a, b) => b.generationsUsed - a.generationsUsed)
                          .slice(0, 8)
                          .map((u) => (
                            <tr
                              key={u.uid}
                              className="hover:bg-white/[0.03] cursor-pointer"
                              onClick={() => {
                                onNavigateTab('users');
                                loadUserDetail(u.uid);
                              }}
                            >
                              <td className="py-3 px-4">
                                <p className="font-medium text-[#F5F5F5]">{u.displayName}</p>
                                <p className="text-xs text-[#A9ABB3]">{u.email}</p>
                              </td>
                              <td className="py-3 px-3">{renderPlanBadge(u)}</td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5F5F5]">
                                {u.proposalCount}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-[#FF8A30]">
                                {u.generationsUsed} / {u.generationLimit}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="lg:col-span-5 bg-[#171719] border border-white/10 rounded-xl p-5 space-y-4">
                  <h2 className="font-display text-base font-semibold text-[#F5F5F5]">
                    Prontidão Técnica do Sistema
                  </h2>
                  <div className="space-y-3 text-xs">
                    {[
                      {
                        label: 'Cakto (Checkout + Webhook)',
                        ok: Boolean(integrations?.caktoConnected),
                        detail: integrations?.caktoConnected
                          ? 'Conectada e pronta'
                          : 'Integração pendente',
                      },
                      {
                        label: 'Firebase Admin Service Account',
                        ok: Boolean(integrations?.serviceAccountConfigured),
                        detail: integrations?.serviceAccountConfigured
                          ? 'Ativa para webhooks e Auth'
                          : 'FIREBASE_SERVICE_ACCOUNT_JSON ausente',
                      },
                      {
                        label: 'Serviço de E-mail Transacional',
                        ok: Boolean(integrations?.emailServiceConfigured),
                        detail: integrations?.emailServiceConfigured
                          ? integrations.emailProvider
                          : 'RESEND_API_KEY / EMAIL_FROM ausentes',
                      },
                      {
                        label: 'API Gemini (Servidor)',
                        ok: Boolean(integrations?.geminiConfigured),
                        detail: integrations?.geminiConfigured
                          ? `Ativa (${health?.model || 'gemini-4-hydrogen'})`
                          : 'GEMINI_API_KEY ausente',
                      },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className="p-3.5 bg-[#080808] border border-white/10 rounded-lg flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-medium text-[#F5F5F5]">{item.label}</p>
                          <p className="text-[#A9ABB3] mt-0.5">{item.detail}</p>
                        </div>
                        <span
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded border shrink-0 ${
                            item.ok
                              ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                              : 'text-amber-300 border-amber-500/30 bg-amber-500/10'
                          }`}
                        >
                          {item.ok ? 'Ativo' : 'Pendente'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: USUÁRIOS */}
          {activeTab === 'users' && (
            <div className="space-y-5">
              {/* Filtros */}
              <div className="bg-[#171719] border border-white/10 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-6 relative">
                  <Search className="w-4 h-4 text-[#A9ABB3] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por nome, e-mail, UID ou ID assinatura Cakto..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5] placeholder:text-[#A9ABB3]/60 focus:outline-none focus:border-[#FF6200]"
                  />
                </div>
                <div className="md:col-span-3">
                  <select
                    value={accountFilter}
                    onChange={(e) =>
                      setAccountFilter(e.target.value as 'all' | 'ativo' | 'bloqueado')
                    }
                    className="w-full px-3 py-2 text-sm bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5]"
                  >
                    <option value="all">Todas as contas</option>
                    <option value="ativo">Contas ativas</option>
                    <option value="bloqueado">Contas bloqueadas</option>
                  </select>
                </div>
                <div className="md:col-span-3">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5]"
                  >
                    <option value="all">Todas as assinaturas</option>
                    <option value="ativo">Assinatura ativa</option>
                    <option value="pendente_pagamento">Pendente</option>
                    <option value="atrasado">Inadimplente / Atrasado</option>
                    <option value="recusado">Pagamento recusado</option>
                    <option value="cancelado">Cancelada</option>
                    <option value="reembolsado">Reembolsada</option>
                    <option value="chargeback">Chargeback</option>
                    <option value="cortesia">Acesso cortesia</option>
                  </select>
                </div>
              </div>

              {/* Tabela Completa de Usuários (10 colunas) */}
              <div className="bg-[#171719] border border-white/10 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-white/10 bg-[#080808]/60 text-xs text-[#A9ABB3]">
                        <th className="py-3 px-4">Nome</th>
                        <th className="py-3 px-3">E-mail</th>
                        <th className="py-3 px-3">ID Único</th>
                        <th className="py-3 px-3">Cadastro</th>
                        <th className="py-3 px-3">Conta</th>
                        <th className="py-3 px-3">Assinatura</th>
                        <th className="py-3 px-3">Último acesso</th>
                        <th className="py-3 px-3 text-right">Propostas</th>
                        <th className="py-3 px-3 text-right">Gerações disp.</th>
                        <th className="py-3 px-3">Próx. renovação</th>
                        <th className="py-3 px-4 text-right">Detalhes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {filteredUsers.map((u) => {
                        const remaining = Math.max(0, u.generationLimit - u.generationsUsed);
                        return (
                          <tr key={u.uid} className="hover:bg-white/[0.03]">
                            <td className="py-3 px-4">
                              <p className="font-medium text-[#F5F5F5]">{u.displayName}</p>
                              {(u.role === 'super_admin' || u.role === 'admin') && (
                                <span className="text-[10px] font-mono font-semibold text-[#FF8A30]">
                                  {u.role === 'super_admin' ? 'SUPER_ADMIN' : 'ADMIN'}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-[#A9ABB3]">{u.email}</td>
                            <td className="py-3 px-3 font-mono text-xs text-[#A9ABB3]">
                              {u.uid.slice(0, 10)}…
                            </td>
                            <td className="py-3 px-3 font-mono text-xs text-[#A9ABB3] whitespace-nowrap">
                              {u.createdAtMs ? formatDateBR(new Date(u.createdAtMs)) : '—'}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-col items-start gap-1">
                                <span
                                  className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded border ${
                                    u.accountStatus === 'bloqueado'
                                      ? 'text-red-300 border-red-500/30 bg-red-500/10'
                                      : 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                                  }`}
                                >
                                  {u.accountStatus === 'bloqueado' ? 'Bloqueada' : 'Ativa'}
                                </span>
                                {renderActivationBadge(u)}
                              </div>
                            </td>
                            <td className="py-3 px-3">{renderPlanBadge(u)}</td>
                            <td className="py-3 px-3 font-mono text-xs text-[#A9ABB3] whitespace-nowrap">
                              {formatDateTimeBR(u.lastAccessAtMs)}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5F5F5]">
                              {u.proposalCount}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5F5F5]">
                              {remaining} / {u.generationLimit}
                            </td>
                            <td className="py-3 px-3 font-mono text-xs text-[#A9ABB3] whitespace-nowrap">
                              {u.planExpiresAtMs > 0
                                ? formatDateBR(new Date(u.planExpiresAtMs))
                                : '—'}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => loadUserDetail(u.uid)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Abrir
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredUsers.length === 0 && (
                        <tr>
                          <td colSpan={11} className="py-10 text-center text-sm text-[#A9ABB3]">
                            Nenhum usuário corresponde aos filtros selecionados.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: ASSINATURAS */}
          {activeTab === 'subscriptions' && (
            <div className="bg-[#171719] border border-white/10 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#F5F5F5]">
                    Assinaturas e Acessos Cortesia
                  </h2>
                  <p className="text-xs text-[#A9ABB3] mt-0.5">
                    Acessos manuais de cortesia nunca alteram o estado financeiro real da Cakto.
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-white/10 bg-[#080808]/60 text-xs text-[#A9ABB3]">
                      <th className="py-3 px-4">Cliente</th>
                      <th className="py-3 px-3">Origem / Tipo</th>
                      <th className="py-3 px-3">Status Cakto Real</th>
                      <th className="py-3 px-3">ID Assinatura Cakto</th>
                      <th className="py-3 px-3">Ativação</th>
                      <th className="py-3 px-3">Fim do período pago</th>
                      <th className="py-3 px-4 text-right">Gerenciar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {(overview?.users || []).map((u) => (
                      <tr key={u.uid} className="hover:bg-white/[0.03]">
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#F5F5F5]">{u.displayName}</p>
                          <p className="text-xs text-[#A9ABB3]">{u.email}</p>
                        </td>
                        <td className="py-3 px-3 text-xs text-[#F5F5F5]">
                          {u.accessType === 'assinatura_cakto'
                            ? 'Assinatura Cakto'
                            : u.courtesyActive
                            ? 'Cortesia de teste'
                            : 'Sem acesso ativo'}
                        </td>
                        <td className="py-3 px-3">{renderPlanBadge(u)}</td>
                        <td className="py-3 px-3 font-mono text-xs text-[#A9ABB3]">
                          {u.caktoSubscriptionId || '—'}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-[#A9ABB3]">
                          {u.activatedAtMs > 0 ? formatDateBR(new Date(u.activatedAtMs)) : '—'}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-[#A9ABB3]">
                          {u.planExpiresAtMs > 0 ? formatDateBR(new Date(u.planExpiresAtMs)) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => loadUserDetail(u.uid)}
                            className="px-3 py-1.5 text-xs font-medium text-[#F5F5F5] bg-[#080808] border border-white/15 hover:border-[#FF6200] rounded-lg"
                          >
                            Ver detalhes
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: PAGAMENTOS */}
          {activeTab === 'payments' && (
            <div className="space-y-5">
              <div className="bg-[#171719] border border-white/10 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#F5F5F5]">
                      Histórico de Cobranças Recebidas (Cakto)
                    </h2>
                    <p className="text-xs text-[#A9ABB3] mt-0.5">
                      Somente transações confirmadas por assinatura criptográfica do webhook aparecem aqui.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {!integrations?.caktoConnected && (
                      <span className="px-2.5 py-1 text-xs font-medium text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded">
                        Integração Cakto pendente
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={reconcileBusy}
                      onClick={handleRunReconciliation}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg disabled:opacity-50"
                    >
                      {reconcileBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      Reconciliar pagamentos e ciclos
                    </button>
                  </div>
                </div>

                {reconcileResult && (
                  <div className="p-5 bg-[#080808] border-b border-white/10 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#FF8A30]">
                        Reconciliação executada em {formatDateTimeBR(reconcileResult.checkedAtMs)}
                      </span>
                      <span className="text-[#A9ABB3]">{reconcileResult.caktoApiStatus}</span>
                    </div>
                    <p className="text-[#F5F5F5]">{reconcileResult.summary}</p>
                    {reconcileResult.mismatchesFound.length > 0 && (
                      <div className="pt-2 space-y-1">
                        {reconcileResult.mismatchesFound.map((m, idx) => (
                          <p key={idx} className="text-[#A9ABB3]">
                            • <strong className="text-[#F5F5F5]">{m.email}</strong>: {m.issue} →{' '}
                            <span className="text-emerald-400">{m.actionTaken}</span>
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                )}

              {(overview?.billingTransactions || []).length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-medium text-[#F5F5F5]">
                    Nenhuma cobrança recebida até o momento
                  </p>
                  <p className="text-xs text-[#A9ABB3]">
                    Quando a Cakto enviar eventos autenticados para o webhook, as faturas, renovações, reembolsos e chargebacks serão listados aqui.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-white/10 bg-[#080808]/60 text-xs text-[#A9ABB3]">
                        <th className="py-3 px-4">Data</th>
                        <th className="py-3 px-3">E-mail</th>
                        <th className="py-3 px-3">Evento</th>
                        <th className="py-3 px-3">Ciclo / Assinatura</th>
                        <th className="py-3 px-3 text-right">Valor</th>
                        <th className="py-3 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {overview!.billingTransactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-3 px-4 font-mono text-xs text-[#A9ABB3]">
                            {formatDateTimeBR(tx.createdAtMs)}
                          </td>
                          <td className="py-3 px-3 text-[#F5F5F5]">{tx.customerEmail}</td>
                          <td className="py-3 px-3 font-mono text-xs text-[#FF8A30]">
                            {tx.eventType}
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-[#A9ABB3]">
                            {tx.cycleId || tx.caktoSubscriptionId || '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5F5F5]">
                            {formatCurrencyBRL(tx.amountBRL)}
                          </td>
                          <td className="py-3 px-4 text-xs uppercase font-semibold text-[#F5F5F5]">
                            {tx.status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              </div>
            </div>
          )}

          {/* TAB 5: CRÉDITOS DE IA */}
          {activeTab === 'credits' && (
            <div className="space-y-6">
              <div className="bg-[#171719] border border-white/10 rounded-xl p-6 space-y-4">
                <h2 className="font-display text-base font-semibold text-[#F5F5F5]">
                  Conceder Créditos Adicionais de IA
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-4">
                    <label className="block text-xs text-[#A9ABB3] mb-1">Usuário</label>
                    <select
                      value={quickCreditUid}
                      onChange={(e) => setQuickCreditUid(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5]"
                    >
                      {(overview?.users || []).map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.displayName} ({u.email}) — {u.generationsUsed}/{u.generationLimit}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs text-[#A9ABB3] mb-1">Créditos (+/-)</label>
                    <input
                      type="number"
                      min={-500}
                      max={5000}
                      value={quickCreditAmount}
                      onChange={(e) => setQuickCreditAmount(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5]"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="block text-xs text-[#A9ABB3] mb-1">Motivo (auditoria)</label>
                    <input
                      type="text"
                      maxLength={300}
                      value={quickCreditReason}
                      onChange={(e) => setQuickCreditReason(e.target.value)}
                      placeholder="Ex.: Bonificação de suporte técnico"
                      className="w-full px-3 py-2 text-sm bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5]"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="button"
                      disabled={actionBusy || !quickCreditUid}
                      onClick={() =>
                        handleGrantCredits(
                          quickCreditUid,
                          quickCreditAmount,
                          quickCreditReason,
                          () => setQuickCreditReason('')
                        )
                      }
                      className="w-full py-2 px-4 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg disabled:opacity-50"
                    >
                      Aplicar
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-[#171719] border border-white/10 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-white/10">
                  <h3 className="font-display text-base font-semibold text-[#F5F5F5]">
                    Histórico Imutável de Créditos
                  </h3>
                </div>
                {(overview?.creditLogs || []).length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#A9ABB3]">
                    Nenhum ajuste ou renovação de crédito registrado ainda.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-white/10 bg-[#080808]/60 text-xs text-[#A9ABB3]">
                          <th className="py-3 px-4">Data</th>
                          <th className="py-3 px-3">Cliente</th>
                          <th className="py-3 px-3">Tipo</th>
                          <th className="py-3 px-3 text-right">Delta</th>
                          <th className="py-3 px-3 text-right">Novo limite</th>
                          <th className="py-3 px-3">Motivo</th>
                          <th className="py-3 px-4">Autor</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {overview!.creditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-3 px-4 font-mono text-xs text-[#A9ABB3]">
                              {formatDateTimeBR(log.createdAtMs)}
                            </td>
                            <td className="py-3 px-3 text-[#F5F5F5]">{log.targetEmail}</td>
                            <td className="py-3 px-3 font-mono text-xs text-[#FF8A30]">
                              {log.actionType}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5F5F5]">
                              {log.delta >= 0 ? `+${log.delta}` : log.delta}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5F5F5]">
                              {log.newLimit}
                            </td>
                            <td className="py-3 px-3 text-xs text-[#A9ABB3]">{log.reason}</td>
                            <td className="py-3 px-4 text-xs text-[#A9ABB3]">{log.actorEmail}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: INTEGRAÇÕES > CAKTO & E-MAIL */}
          {activeTab === 'integrations' && (
            <div className="space-y-6">
              {/* Integrações > Cakto */}
              <div className="bg-[#171719] border border-white/10 rounded-xl p-6 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#FF8A30]">
                      Integrações &gt; Cakto
                    </p>
                    <h2 className="font-display text-xl font-bold text-[#F5F5F5] mt-1">
                      Gateway de Assinatura Recorrente (R$ 97,00/mês)
                    </h2>
                    <p className="text-xs text-[#A9ABB3] mt-1">
                      O acesso pago só é liberado mediante evento validado por assinatura no backend. Retorno de navegador não ativa assinatura.
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={`px-3 py-1 text-xs font-semibold rounded border ${
                        integrations?.caktoConnected
                          ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                          : 'text-amber-300 border-amber-500/30 bg-amber-500/10'
                      }`}
                    >
                      {integrations?.caktoConnected ? 'Conectada' : 'Integração pendente'}
                    </span>
                    <button
                      type="button"
                      disabled={diagBusy}
                      onClick={handleRunDiagnostics}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg disabled:opacity-50"
                    >
                      {diagBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      Consultar testes e status
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 bg-[#080808] border border-white/10 rounded-xl space-y-1.5">
                    <p className="text-[#A9ABB3]">Produto e Oferta configurados</p>
                    <p className="font-mono text-[#F5F5F5]">
                      Produto: {settingsForm.caktoProductId || 'Não informado (configure em Configurações)'}
                    </p>
                    <p className="font-mono text-[#F5F5F5]">
                      Oferta: {settingsForm.caktoOfferId || 'Não informada (configure em Configurações)'}
                    </p>
                  </div>

                  <div className="p-4 bg-[#080808] border border-white/10 rounded-xl space-y-2">
                    <p className="text-[#A9ABB3]">URL de Checkout (variável segura CHECKOUT_CAKTO_URL)</p>
                    <p className="font-mono text-[#F5F5F5]">
                      {integrations?.checkoutUrlConfigured
                        ? 'Configurada no servidor (botões da landing page ativos)'
                        : 'Checkout em configuração — defina CHECKOUT_CAKTO_URL no ambiente do servidor'}
                    </p>
                  </div>

                  <div className="md:col-span-2 p-4 bg-[#080808] border border-white/10 rounded-xl flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[#A9ABB3]">URL pública do endpoint de webhook</p>
                      <code className="font-mono text-xs sm:text-sm text-[#FF8A30] break-all">
                        {webhookPublicUrl}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(webhookPublicUrl).catch(() => {});
                        setCopiedWebhook(true);
                        setTimeout(() => setCopiedWebhook(false), 2000);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F5F5F5] bg-[#171719] border border-white/15 rounded-lg hover:border-[#FF6200]"
                    >
                      {copiedWebhook ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedWebhook ? 'Copiado' : 'Copiar URL'}
                    </button>
                  </div>
                </div>

                {diagResult && (
                  <div className="p-4 bg-[#080808] border border-[#FF6200]/30 rounded-xl text-xs space-y-1">
                    <p className="font-semibold text-[#FF8A30]">
                      Resultado da consulta realizada em {formatDateTimeBR(diagResult.checkedAtMs)}
                    </p>
                    <p className="text-[#A9ABB3]">
                      Eventos recebidos: <span className="text-[#F5F5F5] font-mono">{diagResult.totalEventsReceived}</span> · Erros/Inválidos:{' '}
                      <span className="text-[#F5F5F5] font-mono">{diagResult.failedEventsCount}</span> · Último processamento:{' '}
                      <span className="text-[#F5F5F5] font-mono">{diagResult.lastEventStatus}</span>
                    </p>
                  </div>
                )}

                {/* Eventos Recebidos da Cakto */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-[#F5F5F5]">
                      Eventos Recebidos e Histórico de Erros (Cakto)
                    </h3>
                    <button
                      type="button"
                      disabled={reconcileBusy}
                      onClick={handleRunReconciliation}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F5F5F5] bg-[#080808] border border-white/15 hover:border-[#FF6200] rounded-lg disabled:opacity-50"
                    >
                      {reconcileBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5 text-[#FF8A30]" />
                      )}
                      Reconciliar agora
                    </button>
                  </div>
                  {(overview?.caktoEvents || []).length === 0 ? (
                    <div className="p-6 bg-[#080808] border border-white/10 rounded-xl text-center text-xs text-[#A9ABB3]">
                      Nenhum evento Cakto recebido ainda.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-white/10 rounded-xl">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-white/10 bg-[#080808] text-[#A9ABB3]">
                            <th className="py-2.5 px-3">Recebido em</th>
                            <th className="py-2.5 px-3">Evento</th>
                            <th className="py-2.5 px-3">E-mail</th>
                            <th className="py-2.5 px-3">Assinatura / Transação</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3">Erro / Detalhe</th>
                            <th className="py-2.5 px-3 text-right">Ações</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {overview!.caktoEvents.map((ev) => (
                            <tr key={ev.id}>
                              <td className="py-2.5 px-3 font-mono text-[#A9ABB3] whitespace-nowrap">
                                {formatDateTimeBR(ev.receivedAtMs)}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[#FF8A30]">
                                {ev.eventType}
                              </td>
                              <td className="py-2.5 px-3 text-[#F5F5F5]">{ev.customerEmail || '—'}</td>
                              <td className="py-2.5 px-3 font-mono text-[#A9ABB3]">
                                {ev.caktoSubscriptionId || ev.caktoTransactionId || ev.cycleId || '—'}
                              </td>
                              <td className="py-2.5 px-3">
                                <span
                                  className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                                    ev.signatureValid && ev.processed
                                      ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                                      : 'text-red-300 border-red-500/30 bg-red-500/10'
                                  }`}
                                >
                                  {ev.status}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-[#A9ABB3] max-w-xs truncate">
                                {ev.errorMessage || (ev.idempotentDuplicate ? 'Duplicado (idempotente)' : 'OK')}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                                {ev.rawPayloadJson && (
                                  <button
                                    type="button"
                                    onClick={() => setInspectedEvent(ev)}
                                    className="px-2.5 py-1 text-[11px] text-[#F5F5F5] bg-[#080808] border border-white/15 hover:border-[#FF6200] rounded"
                                  >
                                    Payload
                                  </button>
                                )}
                                {ev.signatureValid && !ev.processed && ev.rawPayloadJson && (
                                  <button
                                    type="button"
                                    disabled={reprocessBusyId === ev.id}
                                    onClick={() => handleReprocessEvent(ev)}
                                    className="px-2.5 py-1 text-[11px] font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded disabled:opacity-50"
                                  >
                                    {reprocessBusyId === ev.id ? 'Processando...' : 'Reprocessar'}
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {inspectedEvent && (
                    <div className="p-4 bg-[#080808] border border-white/15 rounded-xl space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#FF8A30]">
                          Payload sanitizado do evento {inspectedEvent.id} ({inspectedEvent.eventType})
                        </span>
                        <button
                          type="button"
                          onClick={() => setInspectedEvent(null)}
                          className="text-[#A9ABB3] hover:text-[#F5F5F5]"
                        >
                          Fechar
                        </button>
                      </div>
                      <p className="text-[#A9ABB3]">
                        Produto: <span className="font-mono text-[#F5F5F5]">{inspectedEvent.caktoProductId || '—'}</span> ·
                        Oferta: <span className="font-mono text-[#F5F5F5]">{inspectedEvent.caktoOfferId || '—'}</span> ·
                        Moeda: <span className="font-mono text-[#F5F5F5]">{inspectedEvent.currency || 'BRL'}</span>
                      </p>
                      <pre className="p-3 bg-[#171719] border border-white/10 rounded-lg overflow-x-auto text-[11px] text-[#F5F5F5]">
                        {inspectedEvent.rawPayloadJson}
                      </pre>
                    </div>
                  )}
                </div>
              </div>

              {/* Serviço de E-mail Transacional */}
              <div className="bg-[#171719] border border-white/10 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#F5F5F5]">
                      Serviço de E-mail Transacional (Convites de Ativação)
                    </h3>
                    <p className="text-xs text-[#A9ABB3] mt-0.5">
                      Configuração via <code className="font-mono">RESEND_API_KEY</code>, <code className="font-mono">EMAIL_FROM</code> e <code className="font-mono">FIREBASE_SERVICE_ACCOUNT_JSON</code> no servidor.
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 text-xs font-semibold rounded border ${
                      integrations?.emailServiceConfigured && integrations?.serviceAccountConfigured
                        ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                        : 'text-amber-300 border-amber-500/30 bg-amber-500/10'
                    }`}
                  >
                    {integrations?.emailServiceConfigured && integrations?.serviceAccountConfigured
                      ? 'Configurado'
                      : 'Configuração pendente'}
                  </span>
                </div>

                {(overview?.emailLogs || []).length === 0 ? (
                  <p className="text-xs text-[#A9ABB3]">Nenhum registro de envio de e-mail ainda.</p>
                ) : (
                  <div className="overflow-x-auto border border-white/10 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-white/10 bg-[#080808] text-[#A9ABB3]">
                          <th className="py-2.5 px-3">Data</th>
                          <th className="py-2.5 px-3">Destinatário</th>
                          <th className="py-2.5 px-3">Tipo</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3">Detalhe / Erro</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {overview!.emailLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2.5 px-3 font-mono text-[#A9ABB3]">
                              {formatDateTimeBR(log.createdAtMs)}
                            </td>
                            <td className="py-2.5 px-3 text-[#F5F5F5]">{log.toEmail}</td>
                            <td className="py-2.5 px-3 font-mono text-[#A9ABB3]">{log.type}</td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                                  log.status === 'sent'
                                    ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                                    : log.status === 'unconfigured'
                                    ? 'text-amber-300 border-amber-500/30 bg-amber-500/10'
                                    : 'text-red-300 border-red-500/30 bg-red-500/10'
                                }`}
                              >
                                {log.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-[#A9ABB3]">
                              {log.errorMessage || 'Entregue'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 7: AUDITORIA */}
          {activeTab === 'audit' && (
            <div className="bg-[#171719] border border-white/10 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-white/10">
                <h2 className="font-display text-base font-semibold text-[#F5F5F5]">
                  Trilha de Auditoria Administrativa
                </h2>
                <p className="text-xs text-[#A9ABB3] mt-0.5">
                  Registro imutável de bloqueios, concessões de crédito, cortesias, reenvios de convite, bootstrap inicial e alterações de configuração.
                </p>
              </div>
              {(overview?.auditLogs || []).length === 0 ? (
                <div className="p-8 text-center text-sm text-[#A9ABB3]">
                  Nenhum evento de auditoria registrado ainda.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-white/10 bg-[#080808]/60 text-xs text-[#A9ABB3]">
                        <th className="py-3 px-4">Data</th>
                        <th className="py-3 px-3">Ação</th>
                        <th className="py-3 px-3">Administrador</th>
                        <th className="py-3 px-3">Alvo</th>
                        <th className="py-3 px-4">Detalhes / Motivo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {overview!.auditLogs.map((a) => (
                        <tr key={a.id}>
                          <td className="py-3 px-4 font-mono text-xs text-[#A9ABB3] whitespace-nowrap">
                            {formatDateTimeBR(a.createdAtMs)}
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-[#FF8A30]">
                            {a.action}
                          </td>
                          <td className="py-3 px-3 text-xs text-[#F5F5F5]">{a.actorEmail}</td>
                          <td className="py-3 px-3 text-xs text-[#A9ABB3]">
                            {a.targetEmail || a.targetUid || 'Sistema'}
                          </td>
                          <td className="py-3 px-4 text-xs text-[#A9ABB3]">
                            <p className="text-[#F5F5F5]">{a.details}</p>
                            {a.reason && <p className="mt-0.5">Motivo: {a.reason}</p>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 8: CONFIGURAÇÕES & BOOTSTRAP DO PRIMEIRO ADMIN */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              <form
                onSubmit={handleSaveSettings}
                className="bg-[#171719] border border-white/10 rounded-xl p-6 space-y-5"
              >
                <h2 className="font-display text-base font-semibold text-[#F5F5F5]">
                  Configurações Globais & Catálogo Cakto
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-xs font-medium text-[#A9ABB3] mb-1.5">
                      Franquia mensal padrão por ciclo (padrão: 50)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={settingsForm.defaultGenerationLimit}
                      onChange={(e) =>
                        setSettingsForm((p) => ({
                          ...p,
                          defaultGenerationLimit: Math.max(1, Number(e.target.value) || 50),
                        }))
                      }
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5]"
                    />
                  </div>

                  <div className="flex items-center gap-3 pt-5">
                    <input
                      id="allowNewRegsAdmin"
                      type="checkbox"
                      checked={settingsForm.allowNewRegistrations}
                      onChange={(e) =>
                        setSettingsForm((p) => ({
                          ...p,
                          allowNewRegistrations: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-[#FF6200]"
                    />
                    <label htmlFor="allowNewRegsAdmin" className="text-sm text-[#F5F5F5]">
                      Permitir novos cadastros públicos (sempre com papel USER)
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#A9ABB3] mb-1.5">
                      Identificador do Produto na Cakto (opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={settingsForm.caktoProductId}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, caktoProductId: e.target.value }))
                      }
                      placeholder="Ex.: prod_flow_propostas"
                      className="w-full px-3.5 py-2 text-sm font-mono bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#A9ABB3] mb-1.5">
                      Identificador da Oferta na Cakto (opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={settingsForm.caktoOfferId}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, caktoOfferId: e.target.value }))
                      }
                      placeholder="Ex.: offer_mensal_97"
                      className="w-full px-3.5 py-2 text-sm font-mono bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5]"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-[#A9ABB3] mb-1.5">
                      Aviso operacional no painel dos assinantes (opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={settingsForm.maintenanceNotice}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, maintenanceNotice: e.target.value }))
                      }
                      placeholder="Ex.: Atualização programada ou comunicado operacional."
                      className="w-full px-3.5 py-2 text-sm bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5]"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg disabled:opacity-50"
                  >
                    {savingSettings ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    Salvar configurações
                  </button>
                </div>
              </form>

              {/* Documentação de Bootstrap Seguro do Primeiro Super Administrador */}
              <div className="bg-[#171719] border border-white/10 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#FF8A30]">
                  <KeyRound className="w-4 h-4" />
                  <span>Segurança &amp; Atribuição da Custom Claim SUPER_ADMIN</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#A9ABB3] leading-relaxed">
                  <div className="p-4 bg-[#080808] border border-white/10 rounded-lg space-y-2">
                    <p className="font-semibold text-[#F5F5F5]">Fluxo seguro executado via backend</p>
                    <ol className="list-decimal list-inside space-y-1">
                      <li>Configure <code className="font-mono text-[#FF8A30]">FIREBASE_SERVICE_ACCOUNT_JSON</code> e <code className="font-mono text-[#FF8A30]">ADMIN_BOOTSTRAP_UID</code> (e opcionalmente <code className="font-mono text-[#FF8A30]">ADMIN_BOOTSTRAP_EMAIL</code>) no servidor.</li>
                      <li>Crie a conta normalmente no Firebase Auth e confirme o e-mail.</li>
                      <li>Execute uma única vez no backend: <code className="font-mono text-[#F5F5F5]">npm run bootstrap:admin</code> para gravar a custom claim <code className="font-mono text-[#FF8A30]">role=SUPER_ADMIN</code>.</li>
                      <li>Remova as variáveis de bootstrap, defina <code className="font-mono text-[#FF8A30]">ADMIN_BOOTSTRAP_DISABLED=&quot;true&quot;</code> e refaça login em <code className="font-mono text-[#F5F5F5]">/admin/login</code> para renovar o token JWT.</li>
                    </ol>
                  </div>
                  <div className="p-4 bg-[#080808] border border-white/10 rounded-lg space-y-2">
                    <p className="font-semibold text-[#F5F5F5]">Estado atual do mecanismo de bootstrap</p>
                    <p>
                      Bootstrap inicial:{' '}
                      <span className="text-[#F5F5F5] font-semibold">
                        {integrations?.bootstrapCompleted ? 'Concluído e travado' : 'Aguardando execução única'}
                      </span>
                    </p>
                    <p>
                      Trava explícita (<code className="font-mono">ADMIN_BOOTSTRAP_DISABLED</code>):{' '}
                      <span className="text-[#F5F5F5] font-semibold">
                        {integrations?.bootstrapDisabled ? 'Desativado' : 'Habilitado até remoção'}
                      </span>
                    </p>
                    <p className="text-[#A9ABB3]/80">
                      Nenhum cadastro público, e-mail no frontend ou parâmetro de cliente pode conceder papel SUPER_ADMIN.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* DRAWER: DETALHES DO CLIENTE & AÇÕES ADMINISTRATIVAS */}
      {selectedUid && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-2xl bg-[#171719] border-l border-white/15 h-full overflow-y-auto p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <p className="text-xs font-semibold text-[#FF8A30] uppercase tracking-wider">
                  Detalhes do Cliente
                </p>
                <h2 className="font-display text-xl font-bold text-[#F5F5F5] mt-0.5">
                  {userDetail?.user.displayName || 'Carregando...'}
                </h2>
                <p className="text-xs text-[#A9ABB3] font-mono mt-0.5">
                  {userDetail?.user.email} · UID: {selectedUid}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedUid(null);
                  setUserDetail(null);
                }}
                aria-label="Fechar detalhes"
                className="p-2 text-[#A9ABB3] hover:text-[#F5F5F5] rounded-lg hover:bg-white/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailLoading || !userDetail ? (
              <div className="py-16 flex items-center justify-center gap-3 text-sm text-[#A9ABB3]">
                <Loader2 className="w-5 h-5 animate-spin text-[#FF6200]" />
                <span>Carregando dossiê do cliente...</span>
              </div>
            ) : (
              <div className="space-y-6">
                {/* 1. Dados Cadastrais & Situação da Assinatura */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-4 bg-[#080808] border border-white/10 rounded-xl space-y-1.5">
                    <p className="text-[#A9ABB3]">Estado da Conta &amp; Ativação</p>
                    <p className="text-sm font-semibold text-[#F5F5F5]">
                      {userDetail.user.accountStatus === 'bloqueado' ? 'Conta bloqueada' : 'Conta ativa'} ·{' '}
                      {userDetail.user.role.toUpperCase()}
                    </p>
                    <div>{renderActivationBadge(userDetail.user)}</div>
                    {userDetail.user.inviteSentAtMs > 0 && (
                      <p className="text-[#A9ABB3]">
                        Convite enviado em: {formatDateTimeBR(userDetail.user.inviteSentAtMs)}
                      </p>
                    )}
                    {userDetail.user.blockedReason && (
                      <p className="text-red-300">Motivo: {userDetail.user.blockedReason}</p>
                    )}
                    <p className="text-[#A9ABB3]">
                      Último acesso: {formatDateTimeBR(userDetail.user.lastAccessAtMs)}
                    </p>
                  </div>

                  <div className="p-4 bg-[#080808] border border-white/10 rounded-xl space-y-1.5">
                    <p className="text-[#A9ABB3]">Assinatura Cakto &amp; Período Pago</p>
                    <div>{renderPlanBadge(userDetail.user)}</div>
                    <p className="font-mono text-[#A9ABB3]">
                      ID Cakto: {userDetail.user.caktoSubscriptionId || '—'}
                    </p>
                    <p className="text-[#A9ABB3]">
                      Ativação: {userDetail.user.activatedAtMs > 0 ? formatDateBR(new Date(userDetail.user.activatedAtMs)) : '—'} ·{' '}
                      Fim ciclo: {userDetail.user.planExpiresAtMs > 0 ? formatDateBR(new Date(userDetail.user.planExpiresAtMs)) : '—'}
                    </p>
                  </div>
                </div>

                {/* 2. Ações Administrativas Confirmadas */}
                <div className="bg-[#080808] border border-white/10 rounded-xl p-5 space-y-5">
                  <h3 className="font-display text-sm font-semibold text-[#F5F5F5]">
                    Ações Administrativas (validadas e auditadas no servidor)
                  </h3>

                  {/* Bloqueio / Desbloqueio */}
                  <div className="space-y-2 pb-4 border-b border-white/10">
                    <label className="block text-xs text-[#A9ABB3]">
                      Bloquear ou desbloquear acesso
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        maxLength={300}
                        value={blockReason}
                        onChange={(e) => setBlockReason(e.target.value)}
                        placeholder="Motivo obrigatório para bloquear acesso..."
                        className="flex-1 min-w-[200px] px-3 py-2 text-xs bg-[#171719] border border-white/15 rounded-lg text-[#F5F5F5]"
                      />
                      {userDetail.user.accountStatus === 'bloqueado' ? (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleBlockToggle(userDetail.user, false)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#080808] bg-emerald-400 hover:bg-emerald-300 rounded-lg disabled:opacity-50"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Desbloquear acesso
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleBlockToggle(userDetail.user, true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg disabled:opacity-50"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Bloquear acesso
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Conceder Créditos */}
                  <div className="space-y-2 pb-4 border-b border-white/10">
                    <label className="block text-xs text-[#A9ABB3]">
                      Conceder créditos adicionais de IA (atual: {userDetail.user.generationsUsed} usadas de {userDetail.user.generationLimit})
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="number"
                        min={-500}
                        max={5000}
                        value={creditAmount}
                        onChange={(e) => setCreditAmount(Number(e.target.value) || 0)}
                        className="w-24 px-3 py-2 text-xs font-mono tabular-nums bg-[#171719] border border-white/15 rounded-lg text-[#F5F5F5]"
                      />
                      <input
                        type="text"
                        maxLength={300}
                        value={creditReason}
                        onChange={(e) => setCreditReason(e.target.value)}
                        placeholder="Justificativa para concessão..."
                        className="flex-1 min-w-[180px] px-3 py-2 text-xs bg-[#171719] border border-white/15 rounded-lg text-[#F5F5F5]"
                      />
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          handleGrantCredits(
                            userDetail.user.uid,
                            creditAmount,
                            creditReason,
                            () => setCreditReason('')
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Conceder créditos
                      </button>
                    </div>
                  </div>

                  {/* Acesso Cortesia de Teste (sem alterar Cakto) */}
                  <div className="space-y-2 pb-4 border-b border-white/10">
                    <div className="flex items-center justify-between">
                      <label className="text-xs text-[#A9ABB3]">
                        Acesso de teste sem pagamento (cortesia · não altera status financeiro Cakto)
                      </label>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <span className="text-[10px] text-[#A9ABB3] block mb-0.5">Dias</span>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={courtesyDays}
                          onChange={(e) => setCourtesyDays(Math.max(1, Number(e.target.value) || 7))}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#171719] border border-white/15 rounded-lg text-[#F5F5F5]"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-[#A9ABB3] block mb-0.5">Limite IA</span>
                        <input
                          type="number"
                          min={1}
                          max={5000}
                          value={courtesyLimit}
                          onChange={(e) => setCourtesyLimit(Math.max(1, Number(e.target.value) || 15))}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#171719] border border-white/15 rounded-lg text-[#F5F5F5]"
                        />
                      </div>
                      <div className="col-span-2">
                        <span className="text-[10px] text-[#A9ABB3] block mb-0.5">Motivo</span>
                        <input
                          type="text"
                          maxLength={300}
                          value={courtesyReason}
                          onChange={(e) => setCourtesyReason(e.target.value)}
                          placeholder="Ex.: Avaliação comercial"
                          className="w-full px-2.5 py-1.5 text-xs bg-[#171719] border border-white/15 rounded-lg text-[#F5F5F5]"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleCourtesy(userDetail.user, 'grant')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#080808] bg-[#FF8A30] hover:bg-[#FF6200] rounded-lg disabled:opacity-50"
                      >
                        <Gift className="w-3.5 h-3.5" />
                        Ativar cortesia de teste
                      </button>
                      {userDetail.user.courtesyActive && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleCourtesy(userDetail.user, 'revoke')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-300 bg-red-500/10 border border-red-500/30 hover:bg-red-500/20 rounded-lg disabled:opacity-50"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          Revogar acesso de teste
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Reenvio de convite de ativação */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-[#A9ABB3]">
                      <p className="font-medium text-[#F5F5F5]">Convite de ativação e definição de senha</p>
                      <p>Envia e-mail transacional real pelo servidor (ou registra erro se não configurado).</p>
                    </div>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleResendInvite(userDetail.user)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F5F5F5] bg-[#171719] border border-white/15 hover:border-[#FF6200] rounded-lg disabled:opacity-50"
                    >
                      <Mail className="w-3.5 h-3.5 text-[#FF8A30]" />
                      Reenviar convite de ativação
                    </button>
                  </div>
                </div>

                {/* 3. Propostas Criadas: SOMENTE contagem e metadados mínimos */}
                <div className="bg-[#080808] border border-white/10 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-[#F5F5F5] flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#FF6200]" />
                      Propostas Criadas ({userDetail.proposalCount})
                    </h3>
                    <span className="text-[11px] text-[#A9ABB3]">
                      Conteúdo comercial protegido por privacidade
                    </span>
                  </div>
                  {userDetail.proposalMeta.length === 0 ? (
                    <p className="text-xs text-[#A9ABB3]">Nenhuma proposta registrada.</p>
                  ) : (
                    <div className="divide-y divide-white/10 text-xs">
                      {userDetail.proposalMeta.slice(0, 10).map((pm) => (
                        <div key={pm.id} className="py-2 flex items-center justify-between gap-3">
                          <span className="font-mono text-[#A9ABB3]">{pm.id}</span>
                          <span className="text-[#F5F5F5]">
                            {pm.status} · {pm.aiGenerated ? pm.aiModel || 'IA' : 'Manual'}
                          </span>
                          <span className="font-mono text-[#A9ABB3]">
                            {formatDateTimeBR(pm.updatedAtMs)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Histórico de Cobranças, Créditos, E-mails e Auditoria do Cliente */}
                <div className="grid grid-cols-1 gap-4 text-xs">
                  <div className="bg-[#080808] border border-white/10 rounded-xl p-4 space-y-2">
                    <p className="font-semibold text-[#F5F5F5]">
                      Cobranças Recebidas ({userDetail.billingTransactions.length})
                    </p>
                    {userDetail.billingTransactions.length === 0 ? (
                      <p className="text-[#A9ABB3]">Nenhuma transação Cakto registrada.</p>
                    ) : (
                      userDetail.billingTransactions.map((tx) => (
                        <div key={tx.id} className="flex justify-between text-[#A9ABB3]">
                          <span>{tx.eventType} ({tx.status})</span>
                          <span className="font-mono text-[#F5F5F5]">
                            {formatCurrencyBRL(tx.amountBRL)} · {formatDateTimeBR(tx.createdAtMs)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="bg-[#080808] border border-white/10 rounded-xl p-4 space-y-2">
                    <p className="font-semibold text-[#F5F5F5]">
                      Histórico de Créditos ({userDetail.creditLogs.length})
                    </p>
                    {userDetail.creditLogs.length === 0 ? (
                      <p className="text-[#A9ABB3]">Sem movimentações de crédito.</p>
                    ) : (
                      userDetail.creditLogs.slice(0, 6).map((c) => (
                        <div key={c.id} className="flex justify-between text-[#A9ABB3]">
                          <span>
                            {c.actionType}: {c.reason}
                          </span>
                          <span className="font-mono text-[#FF8A30]">
                            {c.delta >= 0 ? `+${c.delta}` : c.delta} → {c.newLimit}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="bg-[#080808] border border-white/10 rounded-xl p-4 space-y-2">
                    <p className="font-semibold text-[#F5F5F5]">
                      E-mails &amp; Auditoria ({userDetail.emailLogs.length + userDetail.auditLogs.length})
                    </p>
                    {userDetail.emailLogs.slice(0, 5).map((em) => (
                      <div key={em.id} className="flex justify-between gap-2 text-[#A9ABB3]">
                        <span>
                          E-mail ({em.status}): {em.errorMessage || 'Enviado'}
                        </span>
                        <span className="font-mono shrink-0">{formatDateTimeBR(em.createdAtMs)}</span>
                      </div>
                    ))}
                    {userDetail.auditLogs.slice(0, 6).map((a) => (
                      <div key={a.id} className="flex justify-between gap-2 text-[#A9ABB3]">
                        <span>
                          [{a.action}] {a.details}
                        </span>
                        <span className="font-mono shrink-0">{formatDateTimeBR(a.createdAtMs)}</span>
                      </div>
                    ))}
                    {userDetail.emailLogs.length === 0 && userDetail.auditLogs.length === 0 && (
                      <p className="text-[#A9ABB3]">Sem eventos registrados ainda.</p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal de Confirmação Segura */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#171719] border border-white/15 rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#F5F5F5]">
              {pendingConfirm.title}
            </h3>
            <p className="text-sm text-[#A9ABB3] leading-relaxed">
              {pendingConfirm.message}
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 text-xs font-medium text-[#A9ABB3] hover:text-[#F5F5F5] bg-[#080808] border border-white/10 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={async () => {
                  const fn = pendingConfirm.onConfirm;
                  setPendingConfirm(null);
                  await fn();
                }}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg disabled:opacity-50 ${
                  pendingConfirm.tone === 'red'
                    ? 'bg-red-600 hover:bg-red-500 text-white'
                    : 'bg-[#FF6200] hover:bg-[#FF8A30] text-[#080808]'
                }`}
              >
                {actionBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
