import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  Search,
  ShieldCheck,
} from 'lucide-react';

interface PaymentConfirmationViewProps {
  onGoToLogin: () => void;
  onGoHome: () => void;
}

export const PaymentConfirmationView: React.FC<PaymentConfirmationViewProps> = ({
  onGoToLogin,
  onGoHome,
}) => {
  const [email, setEmail] = useState('');
  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusCode, setStatusCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCheckStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMessage(null);
    const clean = email.trim().toLowerCase();
    if (!clean || !clean.includes('@')) {
      setErrorMsg('Informe o mesmo e-mail utilizado no checkout da Cakto.');
      return;
    }

    setChecking(true);
    try {
      const res = await fetch('/api/public/payment-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clean }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'Não foi possível verificar agora.');
        return;
      }
      setStatusCode(data.status || 'pending_confirmation');
      setStatusMessage(
        data.message ||
          'Estamos verificando a confirmação do seu pagamento. Confira seu e-mail em instantes.'
      );
    } catch {
      setErrorMsg('Erro de rede ao consultar status. Tente novamente em instantes.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080808] text-[#F5F5F5] flex flex-col justify-center px-4 py-12">
      <div className="max-w-lg w-full mx-auto">
        <button
          type="button"
          onClick={onGoHome}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#A9ABB3] hover:text-[#F5F5F5] mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar à página inicial
        </button>

        <div className="bg-[#171719] border border-white/10 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-[#FF6200]/15 border border-[#FF6200]/40 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5 text-[#FF8A30]" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#FF8A30]">
                Flow Propostas · Pós-Compra
              </p>
              <h1 className="font-display text-2xl font-bold text-[#F5F5F5] mt-1">
                Estamos verificando a confirmação do seu pagamento.
              </h1>
            </div>
          </div>

          <div className="p-4 bg-[#080808] border border-white/10 rounded-xl space-y-2.5 text-sm text-[#A9ABB3] leading-relaxed">
            <div className="flex items-center gap-2 text-[#F5F5F5] font-medium">
              <Mail className="w-4 h-4 text-[#FF8A30]" />
              <span>Próximo passo automático por e-mail</span>
            </div>
            <p>
              Assim que a Cakto confirmar a aprovação da sua assinatura de{' '}
              <strong className="text-[#F5F5F5]">R$ 97,00/mês</strong>, você receberá o e-mail{' '}
              <strong className="text-[#F5F5F5]">
                &ldquo;Seu acesso ao Flow Propostas está pronto!&rdquo;
              </strong>{' '}
              com o botão <strong className="text-[#FF8A30]">ATIVAR MEU ACESSO</strong> para definir sua senha pessoal.
            </p>
            <p className="text-xs text-[#A9ABB3]/80 flex items-center gap-1.5 pt-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              Por segurança, o acesso à ferramenta é liberado exclusivamente após confirmação oficial da Cakto no servidor.
            </p>
          </div>

          {/* Consulta segura de recebimento do webhook */}
          <form onSubmit={handleCheckStatus} className="space-y-3">
            <label className="block text-xs font-medium text-[#A9ABB3]">
              Consultar andamento pelo e-mail usado na compra (opcional)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu-email@empresa.com.br"
                maxLength={160}
                className="flex-1 px-3.5 py-2.5 text-sm bg-[#080808] border border-white/15 rounded-lg text-[#F5F5F5] placeholder:text-[#A9ABB3]/50 focus:outline-none focus:border-[#FF6200]"
              />
              <button
                type="submit"
                disabled={checking}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                {checking ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                Verificar confirmação
              </button>
            </div>
          </form>

          {errorMsg && (
            <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg p-3">
              {errorMsg}
            </p>
          )}

          {statusMessage && (
            <div
              className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-start gap-2.5 ${
                statusCode === 'approved_email_sent' || statusCode === 'already_activated'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-[#080808] border-white/15 text-[#F5F5F5]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 text-[#FF8A30] shrink-0 mt-0.5" />
              <span>{statusMessage}</span>
            </div>
          )}

          <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#A9ABB3]">Já ativou sua senha?</span>
            <button
              type="button"
              onClick={onGoToLogin}
              className="px-4 py-2 text-xs font-semibold text-[#F5F5F5] bg-[#080808] border border-white/15 hover:border-[#FF6200] rounded-lg"
            >
              Entrar na minha conta
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
