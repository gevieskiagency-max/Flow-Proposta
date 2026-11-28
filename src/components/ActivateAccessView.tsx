import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../lib/firebase';

interface ActivateAccessViewProps {
  token: string;
  onGoToLogin: () => void;
  onGoHome: () => void;
  onActivated: () => void;
}

export const ActivateAccessView: React.FC<ActivateAccessViewProps> = ({
  token,
  onGoToLogin,
  onGoHome,
  onActivated,
}) => {
  const [checking, setChecking] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successEmail, setSuccessEmail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const verifyToken = async () => {
      if (!token) {
        setChecking(false);
        setTokenValid(false);
        setStatusError(
          'Link de ativação ausente. Abra diretamente o botão "ATIVAR MEU ACESSO" no e-mail enviado após a confirmação do pagamento.'
        );
        return;
      }
      setChecking(true);
      setStatusError(null);
      try {
        const res = await fetch(
          `/api/auth/activation-status?token=${encodeURIComponent(token)}`
        );
        const data = (await res.json().catch(() => ({}))) as {
          valid?: boolean;
          maskedEmail?: string;
          message?: string;
        };
        if (!active) return;
        if (res.ok && data.valid) {
          setTokenValid(true);
          setMaskedEmail(data.maskedEmail || '');
        } else {
          setTokenValid(false);
          setStatusError(
            data.message || 'Este link de ativação é inválido, já foi usado ou expirou.'
          );
        }
      } catch {
        if (!active) return;
        setTokenValid(false);
        setStatusError('Não foi possível validar o link de ativação agora. Tente novamente.');
      } finally {
        if (active) setChecking(false);
      }
    };
    verifyToken();
    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (password.length < 8) {
      setSubmitError('Escolha uma senha com pelo menos 8 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('A confirmação de senha não confere.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/complete-activation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password, confirmPassword }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        email?: string;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.email) {
        setSubmitError(json.error || 'Não foi possível concluir a ativação da conta.');
        setSubmitting(false);
        return;
      }

      setSuccessEmail(json.email);
      await signInWithEmailAndPassword(auth, json.email, password);
      onActivated();
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Senha definida, mas não foi possível iniciar a sessão automaticamente. Faça login normalmente.'
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080808] text-[#F5F5F5] flex flex-col justify-center px-4 py-12">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={onGoHome}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#A9ABB3] hover:text-[#F5F5F5] mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar à página inicial
        </button>

        <div className="bg-[#171719] border border-white/10 rounded-2xl p-6 sm:p-8 space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#FF8A30]">
              Flow Propostas · Flow Genius
            </p>
            <h1 className="font-display text-2xl font-bold text-[#F5F5F5] mt-1">
              Ativar minha conta e criar senha
            </h1>
            <p className="text-sm text-[#A9ABB3] mt-1.5 leading-relaxed">
              Defina sua senha pessoal de acesso para liberar sua área privada de criação de propostas.
            </p>
          </div>

          {checking ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-sm text-[#A9ABB3]">
              <Loader2 className="w-6 h-6 animate-spin text-[#FF6200]" />
              <span>Validando link de ativação seguro...</span>
            </div>
          ) : successEmail ? (
            <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl space-y-3">
              <div className="flex items-start gap-2.5 text-sm text-emerald-200">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-emerald-100">Conta ativada com sucesso!</p>
                  <p className="text-xs text-emerald-200/80 mt-1">
                    Entrando no painel do Flow Propostas para {successEmail}...
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onGoToLogin}
                className="w-full py-2.5 px-4 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg"
              >
                Ir para o login
              </button>
            </div>
          ) : !tokenValid ? (
            <div className="space-y-4">
              <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl flex items-start gap-3 text-sm text-red-200">
                <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  {statusError || 'Link de ativação inválido ou expirado.'}
                </p>
              </div>
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={onGoToLogin}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg"
                >
                  Ir para Login / Esqueci minha senha
                </button>
                <button
                  type="button"
                  onClick={onGoHome}
                  className="w-full py-2.5 px-4 text-sm font-medium text-[#F5F5F5] bg-[#080808] border border-white/15 rounded-lg hover:border-[#FF6200]/50"
                >
                  Voltar ao início
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {maskedEmail && (
                <div className="p-3 bg-[#080808] border border-white/10 rounded-lg flex items-center gap-2.5 text-xs text-[#A9ABB3]">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Conta verificada: <strong className="text-[#F5F5F5]">{maskedEmail}</strong>
                  </span>
                </div>
              )}

              {submitError && (
                <div className="p-3.5 bg-red-500/10 border border-red-500/30 rounded-lg flex items-start gap-2.5 text-xs sm:text-sm text-red-200">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#A9ABB3] mb-1.5">
                  Criar senha (mínimo 8 caracteres)
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite sua nova senha"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5] placeholder:text-[#A9ABB3]/50 focus:outline-none focus:border-[#FF6200]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A9ABB3] hover:text-[#F5F5F5]"
                    aria-label="Mostrar ou ocultar senha"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A9ABB3] mb-1.5">
                  Confirmar nova senha
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a senha escolhida"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5] placeholder:text-[#A9ABB3]/50 focus:outline-none focus:border-[#FF6200]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-bold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg disabled:opacity-50 transition-colors"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                Definir senha e entrar no Flow Propostas
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
