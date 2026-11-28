import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { verifyServerSessionRole } from '../services/firestoreService';

interface AdminLoginViewProps {
  currentUser: User | null;
  isSuperAdmin: boolean;
  onSuccess: () => void;
  onBackHome: () => void;
  onBackToClientApp: () => void;
}

export const AdminLoginView: React.FC<AdminLoginViewProps> = ({
  currentUser,
  isSuperAdmin,
  onSuccess,
  onBackHome,
  onBackToClientApp,
}) => {
  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [revalidating, setRevalidating] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState<number>(0);

  const mapFirebaseAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return 'Credenciais administrativas inválidas. Verifique e-mail e senha.';
    }
    if (code === 'auth/invalid-email') {
      return 'Informe um endereço de e-mail válido.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Muitas tentativas seguidas detectadas pelo servidor de autenticação. Aguarde alguns minutos antes de tentar novamente.';
    }
    if (code === 'auth/user-disabled') {
      return 'Esta conta foi desativada no Firebase Auth.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Falha de rede ao conectar ao serviço de autenticação.';
    }
    return 'Não foi possível concluir a autenticação administrativa.';
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResetSent(false);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setErrorMsg('Informe o e-mail administrativo.');
      return;
    }
    if (!password) {
      setErrorMsg('Informe a senha de acesso.');
      return;
    }

    setSubmitting(true);
    try {
      // 1. Server-side brute-force precheck
      const preRes = await fetch('/api/admin/auth/login-guard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'check', email: normalizedEmail }),
      });

      if (preRes.status === 429) {
        const preJson = (await preRes.json().catch(() => ({}))) as {
          error?: string;
          retryAfterSec?: number;
        };
        setCooldownSec(Number(preJson.retryAfterSec || 60));
        setErrorMsg(
          preJson.error ||
            'Muitas tentativas de login administrativo. Aguarde antes de tentar novamente.'
        );
        return;
      }

      // 2. Firebase Email & Password authentication
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      setCooldownSec(0);

      if (!cred.user.emailVerified) {
        setErrorMsg(
          'Esta conta ainda não teve o e-mail verificado. Confirme seu e-mail antes de acessar /admin.'
        );
        return;
      }

      // 3. Force fresh JWT claim evaluation & server verification
      const session = await verifyServerSessionRole(cred.user, true);
      if (session.blocked) {
        setErrorMsg(
          session.blockedReason || 'Esta conta encontra-se suspensa pela administração.'
        );
        return;
      }

      if (!session.isSuperAdmin) {
        setErrorMsg(
          'Conta autenticada, porém sem a permissão SUPER_ADMIN no servidor. Apenas o proprietário com custom claim role="SUPER_ADMIN" pode acessar este painel.'
        );
        return;
      }

      onSuccess();
    } catch (err) {
      // Register failure against server rate limit guard
      const guardRes = await fetch('/api/admin/auth/login-guard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'failed', email: normalizedEmail }),
      }).catch(() => null);

      if (guardRes && guardRes.status === 429) {
        const guardJson = (await guardRes.json().catch(() => ({}))) as {
          error?: string;
          retryAfterSec?: number;
        };
        setCooldownSec(Number(guardJson.retryAfterSec || 60));
        setErrorMsg(
          guardJson.error ||
            'Limite de tentativas inválidas excedido. Aguarde antes de tentar novamente.'
        );
      } else {
        setErrorMsg(mapFirebaseAuthError(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResetSent(false);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setErrorMsg('Informe o e-mail administrativo cadastrado para redefinir a senha.');
      return;
    }

    setSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, normalizedEmail);
      setResetSent(true);
    } catch {
      // Neutral confirmation message to prevent account enumeration
      setResetSent(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevalidateToken = async () => {
    if (!currentUser) return;
    setRevalidating(true);
    setErrorMsg(null);
    try {
      await currentUser.reload();
      const session = await verifyServerSessionRole(currentUser, true);
      if (!currentUser.emailVerified) {
        setErrorMsg('E-mail ainda não verificado no Firebase Auth.');
        return;
      }
      if (session.isSuperAdmin && !session.blocked) {
        onSuccess();
      } else {
        setErrorMsg(
          'O token foi atualizado, mas esta conta ainda não possui a custom claim role="SUPER_ADMIN" atribuída pelo backend.'
        );
      }
    } catch {
      setErrorMsg('Não foi possível revalidar o token no servidor.');
    } finally {
      setRevalidating(false);
    }
  };

  const handleSwitchAccount = async () => {
    setErrorMsg(null);
    await signOut(auth);
  };

  return (
    <div className="min-h-screen bg-[#080808] text-[#F5F5F5] flex flex-col justify-between p-6">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-xs font-medium text-[#A9ABB3] hover:text-[#F5F5F5] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar ao site Flow Propostas
        </button>

        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#FF8A30]">
          <Lock className="w-3.5 h-3.5" />
          Área Restrita · SUPER_ADMIN
        </span>
      </header>

      <main className="max-w-md w-full mx-auto my-8">
        {/* Flow Genius Brand Mark */}
        <div className="flex items-center gap-3 mb-6">
          <svg
            width="36"
            height="36"
            viewBox="0 0 36 36"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect width="36" height="36" rx="8" fill="#171719" stroke="#FF6200" strokeOpacity="0.45" />
            <path d="M10 11H26V15H14.5V17.5H23V21.5H14.5V26H10V11Z" fill="#FF6200" />
            <circle cx="24" cy="24" r="2.5" fill="#F5F5F5" />
          </svg>
          <div>
            <p className="font-display text-lg font-bold tracking-tight text-[#F5F5F5]">
              Flow Propostas
            </p>
            <p className="text-xs text-[#A9ABB3]">
              Console Administrativo · Flow Genius
            </p>
          </div>
        </div>

        <div className="bg-[#171719] border border-white/10 rounded-2xl p-7 sm:p-8 space-y-6">
          {/* Case A: Signed-in user already exists in browser, but does not have SUPER_ADMIN */}
          {currentUser && !isSuperAdmin ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#FF6200]/10 border border-[#FF6200]/30 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5 text-[#FF8A30]" />
                </div>
                <div>
                  <h1 className="font-display text-lg font-bold text-[#F5F5F5]">
                    Sessão atual sem privilégio SUPER_ADMIN
                  </h1>
                  <p className="text-xs text-[#A9ABB3] mt-1 leading-relaxed">
                    Você está autenticado como{' '}
                    <span className="text-[#F5F5F5] font-medium">{currentUser.email}</span>, mas esta sessão não possui a custom claim{' '}
                    <code className="font-mono text-[#FF8A30]">role=SUPER_ADMIN</code> validada pelo servidor.
                  </p>
                </div>
              </div>

              <div className="p-3.5 bg-[#080808] border border-white/10 rounded-xl text-xs space-y-1.5">
                <p className="text-[#A9ABB3]">
                  UID da conta:{' '}
                  <code className="font-mono text-[#F5F5F5] select-all">{currentUser.uid}</code>
                </p>
                <p className="text-[#A9ABB3]">
                  E-mail verificado:{' '}
                  <span
                    className={
                      currentUser.emailVerified ? 'text-emerald-400 font-medium' : 'text-amber-300 font-medium'
                    }
                  >
                    {currentUser.emailVerified ? 'Sim' : 'Não — confirme seu e-mail primeiro'}
                  </span>
                </p>
              </div>

              {!currentUser.emailVerified && (
                <div className="space-y-2">
                  {verificationSent && (
                    <p className="text-xs text-emerald-400">
                      Link de verificação enviado para {currentUser.email}.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await sendEmailVerification(currentUser);
                      setVerificationSent(true);
                    }}
                    className="w-full py-2.5 px-4 text-xs font-medium text-[#F5F5F5] bg-[#080808] border border-white/15 hover:border-[#FF6200] rounded-lg transition-colors"
                  >
                    Reenviar e-mail de verificação
                  </button>
                </div>
              )}

              {errorMsg && (
                <div className="p-3.5 bg-red-500/10 border border-red-500/30 rounded-xl flex items-start gap-2.5 text-xs text-red-200">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={revalidating}
                  onClick={handleRevalidateToken}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg transition-colors disabled:opacity-50"
                >
                  {revalidating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  Revalidar permissão (atualizar token)
                </button>

                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-medium text-[#F5F5F5] bg-[#080808] border border-white/15 hover:border-white/30 rounded-lg transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sair e entrar com outra conta
                </button>

                <button
                  type="button"
                  onClick={onBackToClientApp}
                  className="w-full py-2 text-xs font-medium text-[#A9ABB3] hover:text-[#F5F5F5] transition-colors"
                >
                  Ir para minha área de assinante
                </button>
              </div>
            </div>
          ) : mode === 'login' ? (
            <>
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF8A30] mb-2">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Autenticação Exclusiva de Super Administrador</span>
                </div>
                <h1 className="font-display text-2xl font-bold text-[#F5F5F5] tracking-tight">
                  Entrar no painel administrativo
                </h1>
                <p className="text-xs text-[#A9ABB3] mt-1.5 leading-relaxed">
                  Acesso exclusivo por e-mail e senha autorizados no Firebase Authentication com verificação de permissão no servidor.
                </p>
              </div>

              {errorMsg && (
                <div className="p-3.5 bg-red-500/10 border border-red-500/30 rounded-xl flex items-start gap-2.5 text-xs text-red-200 leading-relaxed">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-email"
                    className="block text-xs font-medium text-[#A9ABB3] mb-1.5"
                  >
                    E-mail administrativo
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#A9ABB3] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="admin-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@suaempresa.com.br"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5] placeholder:text-[#A9ABB3]/50 focus:outline-none focus:border-[#FF6200]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="admin-password"
                      className="block text-xs font-medium text-[#A9ABB3]"
                    >
                      Senha
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setResetSent(false);
                        setMode('reset');
                      }}
                      className="text-xs text-[#FF8A30] hover:underline"
                    >
                      Esqueci minha senha
                    </button>
                  </div>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#A9ABB3] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full pl-10 pr-10 py-2.5 text-sm bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5] placeholder:text-[#A9ABB3]/50 focus:outline-none focus:border-[#FF6200]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A9ABB3] hover:text-[#F5F5F5]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {cooldownSec > 0 && (
                  <p className="text-[11px] font-mono text-amber-300">
                    Proteção contra força bruta ativa ({cooldownSec}s recomendados).
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg transition-colors disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  Entrar na área administrativa
                </button>
              </form>
            </>
          ) : (
            <>
              <div>
                <h1 className="font-display text-xl font-bold text-[#F5F5F5]">
                  Recuperar senha administrativa
                </h1>
                <p className="text-xs text-[#A9ABB3] mt-1.5 leading-relaxed">
                  Informe seu e-mail administrativo. Caso a conta exista no Firebase Authentication, enviaremos um link seguro de redefinição.
                </p>
              </div>

              {errorMsg && (
                <div className="p-3.5 bg-red-500/10 border border-red-500/30 rounded-xl flex items-start gap-2.5 text-xs text-red-200">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {resetSent && (
                <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-start gap-2.5 text-xs text-emerald-200 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Se o e-mail estiver cadastrado, você receberá as instruções de redefinição de senha em instantes.
                  </span>
                </div>
              )}

              <form onSubmit={handlePasswordReset} className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-reset-email"
                    className="block text-xs font-medium text-[#A9ABB3] mb-1.5"
                  >
                    E-mail cadastrado
                  </label>
                  <input
                    id="admin-reset-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@suaempresa.com.br"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#FF6200]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg transition-colors disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Enviar link de redefinição
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setResetSent(false);
                    setMode('login');
                  }}
                  className="w-full py-2 text-xs font-medium text-[#A9ABB3] hover:text-[#F5F5F5]"
                >
                  Voltar para o login administrativo
                </button>
              </form>
            </>
          )}
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-[11px] text-[#A9ABB3]/70">
        Flow Genius · Controle de acesso protegido por Firebase Custom Claims e regras de servidor.
      </footer>
    </div>
  );
};
