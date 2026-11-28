import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Building2,
  CreditCard,
  FilePlus2,
  FolderOpen,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, testFirestoreConnection } from './lib/firebase';
import {
  duplicateProposal,
  ensureUserAccount,
  getCompanyProfile,
  getPlatformSettings,
  getProposalById,
  removeProposal,
  subscribeUserAccount,
  subscribeUserProposals,
  verifyServerSessionRole,
} from './services/firestoreService';
import type {
  AppHealth,
  CompanyProfile,
  PlatformSettings,
  Proposal,
  UserAccount,
} from './types/proposal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { AuthView } from './components/AuthView';
import { DashboardView } from './components/DashboardView';
import { ProposalWizard } from './components/ProposalWizard';
import { ProposalEditor } from './components/ProposalEditor';
import { HistoryView } from './components/HistoryView';
import { CompanyProfileView } from './components/CompanyProfileView';
import { SubscriptionView } from './components/SubscriptionView';
import { ADMIN_TAB_PATHS, AdminView, type AdminTab } from './components/AdminView';
import { AdminLoginView } from './components/AdminLoginView';
import { ActivateAccessView } from './components/ActivateAccessView';
import { PaymentConfirmationView } from './components/PaymentConfirmationView';

type AppRoute =
  | 'landing'
  | 'auth'
  | 'admin_login'
  | 'activate'
  | 'payment_confirmation'
  | 'dashboard'
  | 'wizard'
  | 'editor'
  | 'history'
  | 'company'
  | 'subscription'
  | 'admin';

function parseAdminPathname(): { isAdminLogin: boolean; isAdminArea: boolean; tab: AdminTab } {
  try {
    const raw = window.location.pathname.replace(/\/+$/, '') || '/';
    if (raw === '/admin/login') {
      return { isAdminLogin: true, isAdminArea: false, tab: 'overview' };
    }
    if (raw === '/admin') {
      return { isAdminLogin: false, isAdminArea: true, tab: 'overview' };
    }
    if (raw.startsWith('/admin/')) {
      const sub = raw.slice('/admin/'.length);
      if (sub === 'users') return { isAdminLogin: false, isAdminArea: true, tab: 'users' };
      if (sub === 'subscriptions') {
        return { isAdminLogin: false, isAdminArea: true, tab: 'subscriptions' };
      }
      if (sub === 'payments') return { isAdminLogin: false, isAdminArea: true, tab: 'payments' };
      if (sub === 'credits') return { isAdminLogin: false, isAdminArea: true, tab: 'credits' };
      if (sub === 'integrations') {
        return { isAdminLogin: false, isAdminArea: true, tab: 'integrations' };
      }
      if (sub === 'logs' || sub === 'audit') {
        return { isAdminLogin: false, isAdminArea: true, tab: 'audit' };
      }
      if (sub === 'settings') return { isAdminLogin: false, isAdminArea: true, tab: 'settings' };
      return { isAdminLogin: false, isAdminArea: true, tab: 'overview' };
    }
    return { isAdminLogin: false, isAdminArea: false, tab: 'overview' };
  } catch {
    return { isAdminLogin: false, isAdminArea: false, tab: 'overview' };
  }
}

function isActivatePath(): boolean {
  try {
    const p = window.location.pathname;
    return p === '/ativar-acesso' || p.startsWith('/ativar-acesso/');
  } catch {
    return false;
  }
}

function isPaymentConfirmationPath(): boolean {
  try {
    const p = window.location.pathname;
    return p === '/pagamento/confirmacao' || p.startsWith('/pagamento/confirmacao/');
  } catch {
    return false;
  }
}

function readActivationTokenFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('token') || '').trim();
  } catch {
    return '';
  }
}

function readProposalIdFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('proposta');
    return id && id.trim().length > 0 ? id.trim() : null;
  } catch {
    return null;
  }
}

function syncUrlForRoute(
  nextRoute: AppRoute,
  proposalId: string | null,
  push = false,
  adminTab: AdminTab = 'overview'
): void {
  try {
    const url = new URL(window.location.href);
    if (nextRoute === 'admin_login') {
      url.pathname = '/admin/login';
    } else if (nextRoute === 'admin') {
      url.pathname = ADMIN_TAB_PATHS[adminTab] || '/admin';
    } else if (nextRoute === 'activate') {
      url.pathname = '/ativar-acesso';
    } else if (nextRoute === 'payment_confirmation') {
      url.pathname = '/pagamento/confirmacao';
    } else {
      url.pathname = '/';
    }
    if (nextRoute !== 'activate') {
      url.searchParams.delete('token');
    }
    if (nextRoute === 'editor' && proposalId) {
      url.searchParams.set('proposta', proposalId);
    } else {
      url.searchParams.delete('proposta');
    }
    const nextHref = `${url.pathname}${url.search}${url.hash}`;
    const currHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextHref !== currHref) {
      if (push) {
        window.history.pushState({}, '', nextHref);
      } else {
        window.history.replaceState({}, '', nextHref);
      }
    }
  } catch {
    // Ignore history API errors in restricted iframes
  }
}

function MainApp() {
  const initialAdmin = parseAdminPathname();
  const [adminTab, setAdminTab] = useState<AdminTab>(initialAdmin.tab);
  const [route, setRoute] = useState<AppRoute>(() => {
    if (initialAdmin.isAdminLogin) return 'admin_login';
    if (initialAdmin.isAdminArea) return 'admin';
    if (isActivatePath()) return 'activate';
    if (isPaymentConfirmationPath()) return 'payment_confirmation';
    return 'landing';
  });
  const [activationToken, setActivationToken] = useState<string>(() =>
    readActivationTokenFromUrl()
  );
  const intendedAdminRef = useRef<boolean>(initialAdmin.isAdminArea || initialAdmin.isAdminLogin);
  const intendedAdminTabRef = useRef<AdminTab>(initialAdmin.tab);
  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(() =>
    readProposalIdFromUrl()
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [authLoading, setAuthLoading] = useState(true);
  const [sessionChecking, setSessionChecking] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [sessionBlocked, setSessionBlocked] = useState(false);
  const [sessionBlockedReason, setSessionBlockedReason] = useState('');
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [companyProfile, setCompanyProfile] = useState<CompanyProfile | null>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [proposalsLoading, setProposalsLoading] = useState(true);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings | null>(null);
  const [health, setHealth] = useState<AppHealth | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  const refreshHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = (await res.json()) as AppHealth;
        setHealth(data);
      }
    } catch {
      // Health check unreachable
    }
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    refreshHealth();
  }, [refreshHealth]);

  useEffect(() => {
    const onPopState = () => {
      const adm = parseAdminPathname();
      if (adm.isAdminLogin) {
        intendedAdminRef.current = true;
        setRoute('admin_login');
      } else if (adm.isAdminArea) {
        intendedAdminRef.current = true;
        intendedAdminTabRef.current = adm.tab;
        setAdminTab(adm.tab);
        setRoute(auth.currentUser ? 'admin' : 'admin_login');
      } else if (isActivatePath()) {
        setActivationToken(readActivationTokenFromUrl());
        setRoute('activate');
      } else if (isPaymentConfirmationPath()) {
        setRoute('payment_confirmation');
      } else {
        const propId = readProposalIdFromUrl();
        if (propId) {
          setSelectedProposalId(propId);
          setRoute(auth.currentUser ? 'editor' : 'auth');
        } else {
          setRoute(auth.currentUser ? 'dashboard' : 'landing');
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    let unsubAccount: (() => void) | undefined;
    let unsubProposals: (() => void) | undefined;

    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (unsubAccount) unsubAccount();
      if (unsubProposals) unsubProposals();
      setGlobalError(null);
      setDeepLinkError(null);

      const admPath = parseAdminPathname();

      if (!firebaseUser) {
        setUser(null);
        setIsAdmin(false);
        setSessionChecking(false);
        setSessionBlocked(false);
        setSessionBlockedReason('');
        setAccount(null);
        setCompanyProfile(null);
        setProposals([]);
        setProposalsLoading(false);
        setAuthLoading(false);
        const urlPropId = readProposalIdFromUrl();
        if (admPath.isAdminArea) {
          intendedAdminRef.current = true;
          intendedAdminTabRef.current = admPath.tab;
          setAdminTab(admPath.tab);
          syncUrlForRoute('admin_login', null, false);
          setRoute('admin_login');
          return;
        }
        if (admPath.isAdminLogin) {
          intendedAdminRef.current = true;
          setRoute('admin_login');
          return;
        }
        setSelectedProposalId(urlPropId);
        if (isActivatePath()) {
          setActivationToken(readActivationTokenFromUrl());
          setRoute('activate');
          return;
        }
        if (isPaymentConfirmationPath()) {
          setRoute('payment_confirmation');
          return;
        }
        setRoute((curr) => (curr === 'auth' || urlPropId ? 'auth' : 'landing'));
        return;
      }

      setUser(firebaseUser);
      setAuthLoading(false);

      const urlPropId = readProposalIdFromUrl();
      if (admPath.isAdminLogin) {
        setRoute('admin_login');
      } else if (admPath.isAdminArea || intendedAdminRef.current) {
        const targetTab = admPath.isAdminArea ? admPath.tab : intendedAdminTabRef.current;
        intendedAdminRef.current = false;
        setAdminTab(targetTab);
        setRoute('admin');
        syncUrlForRoute('admin', null, false, targetTab);
      } else if (urlPropId) {
        setSelectedProposalId(urlPropId);
        setRoute('editor');
      } else if (isPaymentConfirmationPath()) {
        setRoute('payment_confirmation');
      } else {
        setRoute((curr) =>
          curr === 'landing' || curr === 'auth' || curr === 'activate' ? 'dashboard' : curr
        );
        if (isActivatePath()) {
          syncUrlForRoute('dashboard', null, false);
        }
      }

      if (!firebaseUser.emailVerified) {
        setSessionChecking(false);
        setProposalsLoading(false);
        return;
      }

      setSessionChecking(true);
      setProposalsLoading(true);
      try {
        const forceRefreshForAdmin = admPath.isAdminArea || admPath.isAdminLogin;
        const [acc, serverSession, comp, settings] = await Promise.all([
          ensureUserAccount(firebaseUser),
          verifyServerSessionRole(firebaseUser, forceRefreshForAdmin),
          getCompanyProfile(firebaseUser.uid),
          getPlatformSettings(),
        ]);
        setAccount(acc);
        setIsAdmin(serverSession.isSuperAdmin);
        setSessionBlocked(serverSession.blocked || acc.accountStatus === 'bloqueado');
        setSessionBlockedReason(
          serverSession.blockedReason || acc.blockedReason || ''
        );
        setCompanyProfile(comp);
        setPlatformSettings(settings);
        setSessionChecking(false);

        if (admPath.isAdminLogin && serverSession.isSuperAdmin && !serverSession.blocked) {
          const targetTab = intendedAdminTabRef.current || 'overview';
          setAdminTab(targetTab);
          syncUrlForRoute('admin', null, false, targetTab);
          setRoute('admin');
        }

        // Verify direct URL ?proposta=id ownership against Firestore
        if (urlPropId) {
          try {
            const direct = await getProposalById(urlPropId);
            if (!direct) {
              setDeepLinkError('Proposta não encontrada ou removida.');
            }
          } catch {
            setDeepLinkError(
              'Acesso negado: esta proposta pertence a outro usuário ou não existe.'
            );
          }
        }

        unsubAccount = subscribeUserAccount(
          firebaseUser.uid,
          (updated) => {
            setAccount(updated);
            if (updated.accountStatus === 'bloqueado') {
              setSessionBlocked(true);
              setSessionBlockedReason(updated.blockedReason || '');
            } else {
              setSessionBlocked(false);
              setSessionBlockedReason('');
            }
          },
          (err) => setGlobalError(err.message)
        );

        unsubProposals = subscribeUserProposals(
          firebaseUser.uid,
          (list) => {
            setProposals(list);
            setProposalsLoading(false);
          },
          (err) => {
            setGlobalError(err.message);
            setProposalsLoading(false);
          }
        );
      } catch (err) {
        setGlobalError(
          err instanceof Error ? err.message : 'Falha ao carregar dados da conta.'
        );
        setSessionChecking(false);
        setProposalsLoading(false);
      }
    });

    return () => {
      unsubAuth();
      if (unsubAccount) unsubAccount();
      if (unsubProposals) unsubProposals();
    };
  }, []);

  const navigateTo = (
    nextRoute: AppRoute,
    propId: string | null = null,
    nextAdminTab: AdminTab = adminTab
  ) => {
    setDeepLinkError(null);
    setSelectedProposalId(propId);
    if (nextRoute === 'admin') {
      setAdminTab(nextAdminTab);
    }
    syncUrlForRoute(nextRoute, propId, true, nextAdminTab);
    setRoute(nextRoute);
    setMobileNavOpen(false);
  };

  const handleOpenProposal = (id: string) => {
    navigateTo('editor', id);
  };

  const handleDuplicateProposal = async (proposal: Proposal) => {
    if (!user) return;
    const newId = await duplicateProposal(user.uid, proposal);
    navigateTo('editor', newId);
  };

  const handleDeleteProposal = async (id: string) => {
    await removeProposal(id);
    if (selectedProposalId === id) {
      navigateTo('history', null);
    }
  };

  const handleLogout = async (redirectTarget: 'landing' | 'admin_login' = 'landing') => {
    intendedAdminRef.current = redirectTarget === 'admin_login';
    await signOut(auth);
    setSelectedProposalId(null);
    setDeepLinkError(null);
    setIsAdmin(false);
    setSessionBlocked(false);
    setSessionBlockedReason('');
    syncUrlForRoute(redirectTarget, null, false);
    setRoute(redirectTarget);
    setMobileNavOpen(false);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
          <span>Carregando Flow Propostas...</span>
        </div>
      </div>
    );
  }

  if (route === 'activate') {
    return (
      <ActivateAccessView
        token={activationToken}
        onGoToLogin={() => navigateTo('auth')}
        onGoHome={() => navigateTo('landing')}
        onActivated={() => navigateTo('dashboard')}
      />
    );
  }

  if (route === 'payment_confirmation') {
    return (
      <PaymentConfirmationView
        onGoToLogin={() => navigateTo('auth')}
        onGoHome={() => navigateTo('landing')}
      />
    );
  }

  if (route === 'landing') {
    return (
      <LandingPage
        isAuthenticated={Boolean(user)}
        health={health}
        onCreateProposalCTA={() => navigateTo(user ? 'wizard' : 'auth')}
        onLoginCTA={() => navigateTo(user ? 'dashboard' : 'auth')}
      />
    );
  }

  if (route === 'admin_login') {
    return (
      <AdminLoginView
        currentUser={user}
        isSuperAdmin={isAdmin}
        onSuccess={() => {
          setIsAdmin(true);
          const targetTab = intendedAdminTabRef.current || 'overview';
          navigateTo('admin', null, targetTab);
        }}
        onBackHome={() => navigateTo('landing')}
        onBackToClientApp={() => navigateTo('dashboard')}
      />
    );
  }

  if (route === 'auth' || !user) {
    return <AuthView onBackHome={() => navigateTo('landing')} />;
  }

  if (!user.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8">
          <h1 className="font-display text-xl font-bold text-slate-900">
            Confirme seu e-mail para continuar
          </h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Por segurança, as regras de isolamento exigem que seu e-mail (
            <span className="font-medium text-slate-900">{user.email}</span>) esteja
            verificado antes de gravar propostas no banco de dados.
          </p>
          {verificationSent && (
            <p className="mt-3 text-xs font-medium text-emerald-700">
              Novo link de confirmação enviado. Verifique sua caixa de entrada e recarregue esta página.
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={async () => {
                await sendEmailVerification(user);
                setVerificationSent(true);
              }}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
            >
              Reenviar e-mail de confirmação
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Já confirmei
            </button>
            <button
              type="button"
              onClick={() => handleLogout('landing')}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Sair
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (route === 'admin') {
    if (sessionChecking) {
      return (
        <div className="min-h-screen bg-[#080808] text-[#F5F5F5] flex items-center justify-center p-6">
          <div className="flex items-center gap-3 text-sm text-[#A9ABB3]">
            <Loader2 className="w-5 h-5 animate-spin text-[#FF6200]" />
            <span>Verificando custom claim SUPER_ADMIN no servidor...</span>
          </div>
        </div>
      );
    }
    return (
      <AdminView
        user={user}
        isAdmin={isAdmin}
        activeTab={adminTab}
        onNavigateTab={(tab) => navigateTo('admin', null, tab)}
        health={health}
        onRefreshHealth={refreshHealth}
        onBackToApp={() => navigateTo('dashboard')}
        onLogout={() => handleLogout('admin_login')}
      />
    );
  }

  if (sessionBlocked || account?.accountStatus === 'bloqueado') {
    const reasonText =
      sessionBlockedReason ||
      account?.blockedReason ||
      'Sua conta foi suspensa pela administração da Flow Genius.';
    return (
      <div className="min-h-screen bg-[#080808] text-[#F5F5F5] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#171719] border border-red-500/30 rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto">
            <Ban className="w-6 h-6 text-red-400" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#F5F5F5]">
            Acesso suspenso
          </h1>
          <p className="text-sm text-[#A9ABB3] leading-relaxed">{reasonText}</p>
          <p className="text-xs text-[#A9ABB3]">
            Conta: <span className="text-[#F5F5F5]">{user.email}</span>
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg"
          >
            <LogOut className="w-4 h-4" />
            Sair da conta
          </button>
        </div>
      </div>
    );
  }

  const activeProposal = selectedProposalId
    ? proposals.find((p) => p.id === selectedProposalId) || null
    : null;

  const remainingGenerations = account
    ? Math.max(0, account.generationLimit - account.generationsUsed)
    : 0;

  const navItems: Array<{
    id: AppRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { id: 'dashboard', label: 'Painel', icon: LayoutDashboard, visible: true },
    { id: 'wizard', label: 'Nova Proposta', icon: FilePlus2, visible: true },
    { id: 'history', label: 'Histórico', icon: FolderOpen, visible: true },
    { id: 'company', label: 'Empresa', icon: Building2, visible: true },
    { id: 'subscription', label: 'Assinatura', icon: CreditCard, visible: true },
    { id: 'admin', label: 'Administração', icon: ShieldCheck, visible: isAdmin },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Sidebar Desktop (oculta na impressão) */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="px-6 py-5 border-b border-slate-200">
          <button
            type="button"
            onClick={() => navigateTo('landing')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 text-left"
          >
            Flow Propostas
          </button>
        </div>

        <nav className="flex-1 px-4 py-5 space-y-1">
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const Icon = item.icon;
              const active =
                route === item.id || (route === 'editor' && item.id === 'history');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-xs text-slate-500">Saldo de gerações</p>
            <p className="font-mono-tabular text-sm font-semibold text-slate-900 mt-0.5">
              {account ? `${remainingGenerations} de ${account.generationLimit}` : '—'}
            </p>
          </div>

          <div className="px-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {account?.displayName || user.displayName || 'Usuário'}
              </p>
              <p className="text-xs text-slate-500 truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sair da conta"
              className="p-2 text-slate-500 hover:text-red-700 rounded-lg hover:bg-slate-100 shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Topbar Mobile compacta */}
      <header className="no-print lg:hidden sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => navigateTo('dashboard')}
          className="font-display text-base font-bold text-slate-900 whitespace-nowrap"
        >
          Flow Propostas
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigateTo('wizard')}
            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg whitespace-nowrap"
          >
            Nova proposta
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            aria-label="Abrir menu"
            className="p-2 text-slate-700 rounded-lg hover:bg-slate-100"
          >
            {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Menu Mobile */}
      {mobileNavOpen && (
        <div className="no-print lg:hidden bg-white border-b border-slate-200 px-4 py-3 space-y-1">
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                    route === item.id ? 'bg-slate-900 text-white' : 'text-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-red-700 rounded-lg"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair da conta</span>
          </button>
        </div>
      )}

      {/* Área Principal */}
      <main className="flex-1 lg:pl-64">
        <div className="p-4 sm:p-8 lg:p-10">
          {platformSettings?.maintenanceNotice && (
            <div className="no-print max-w-6xl mx-auto mb-6 p-3.5 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-900">
              {platformSettings.maintenanceNotice}
            </div>
          )}

          {globalError && (
            <div className="no-print max-w-6xl mx-auto mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-sm text-red-800">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{globalError}</span>
            </div>
          )}

          {route === 'dashboard' && (
            <DashboardView
              account={account}
              isSuperAdmin={isAdmin}
              companyProfile={companyProfile}
              proposals={proposals}
              health={health}
              loading={proposalsLoading}
              onCreateProposal={() => navigateTo('wizard')}
              onOpenProposal={handleOpenProposal}
              onDuplicateProposal={handleDuplicateProposal}
              onDeleteProposal={handleDeleteProposal}
              onNavigateHistory={() => navigateTo('history')}
              onNavigateProfile={() => navigateTo('company')}
              onNavigateSubscription={() => navigateTo('subscription')}
            />
          )}

          {route === 'wizard' && (
            <ProposalWizard
              user={user}
              account={account}
              isSuperAdmin={isAdmin}
              companyProfile={companyProfile}
              health={health}
              onCancel={() => navigateTo('dashboard')}
              onCreated={(id) => navigateTo('editor', id)}
            />
          )}

          {route === 'editor' && (
            activeProposal ? (
              <ProposalEditor
                user={user}
                account={account}
                isSuperAdmin={isAdmin}
                companyProfile={companyProfile}
                health={health}
                proposal={activeProposal}
                onBack={() => navigateTo('history')}
              />
            ) : proposalsLoading ? (
              <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-8 flex items-center justify-center gap-3 text-sm text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                <span>Carregando proposta...</span>
              </div>
            ) : (
              <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-8 text-center">
                <p className="text-base font-semibold text-slate-900">
                  {deepLinkError || 'Proposta não encontrada'}
                </p>
                <p className="text-sm text-slate-600 mt-1">
                  Cada usuário tem acesso exclusivo às próprias propostas. Selecione uma proposta no histórico ou crie uma nova.
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo('history')}
                  className="mt-4 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg"
                >
                  Ir para histórico
                </button>
              </div>
            )
          )}

          {route === 'history' && (
            <HistoryView
              proposals={proposals}
              loading={proposalsLoading}
              onCreateProposal={() => navigateTo('wizard')}
              onOpenProposal={handleOpenProposal}
              onDuplicateProposal={handleDuplicateProposal}
              onDeleteProposal={handleDeleteProposal}
            />
          )}

          {route === 'company' && (
            <CompanyProfileView
              user={user}
              account={account}
              companyProfile={companyProfile}
              proposals={proposals}
              onSaved={(prof) => setCompanyProfile(prof)}
            />
          )}

          {route === 'subscription' && (
            <SubscriptionView
              account={account}
              isSuperAdmin={isAdmin}
              health={health}
              onRefreshHealth={refreshHealth}
            />
          )}
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
