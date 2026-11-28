import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  formatCurrencyBRL,
  getPlanBlockReason,
  parsePriceBRL,
  TONE_LABELS,
  type AppHealth,
  type CompanyProfile,
  type ProposalInput,
  type ProposalMessages,
  type ProposalSections,
  type ProposalTone,
  type UserAccount,
} from '../types/proposal';
import { createProposal, generateSafeId } from '../services/firestoreService';

interface ProposalWizardProps {
  user: User;
  account: UserAccount | null;
  isSuperAdmin?: boolean;
  companyProfile: CompanyProfile | null;
  health: AppHealth | null;
  onCancel: () => void;
  onCreated: (proposalId: string) => void;
}

export const ProposalWizard: React.FC<ProposalWizardProps> = ({
  user,
  account,
  isSuperAdmin = false,
  companyProfile,
  health,
  onCancel,
  onCreated,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [providerCompany, setProviderCompany] = useState('');
  const [providerContact, setProviderContact] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientCompany, setClientCompany] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [serviceDescription, setServiceDescription] = useState('');
  const [objective, setObjective] = useState('');
  const [deliverables, setDeliverables] = useState<string[]>(['']);
  const [priceInput, setPriceInput] = useState('');
  const [deadline, setDeadline] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [validity, setValidity] = useState('15 dias corridos');
  const [notes, setNotes] = useState('');
  const [tone, setTone] = useState<ProposalTone>('profissional');

  const [generating, setGenerating] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Synchronous submission & idempotency guard against rapid double-clicks
  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(generateSafeId('idem'));

  useEffect(() => {
    idempotencyKeyRef.current = generateSafeId('idem');
  }, [
    providerCompany,
    clientName,
    serviceName,
    serviceDescription,
    objective,
    priceInput,
    deadline,
    paymentTerms,
    validity,
    notes,
    tone,
    deliverables,
  ]);

  useEffect(() => {
    if (companyProfile) {
      setProviderCompany((prev) => prev || companyProfile.companyName || '');
      const contactParts = [
        companyProfile.email,
        companyProfile.phone,
        companyProfile.cityState,
      ].filter(Boolean);
      if (contactParts.length > 0) {
        setProviderContact((prev) => prev || contactParts.join(' · '));
      }
      setTone(companyProfile.defaultTone || 'profissional');
      if (companyProfile.defaultPaymentTerms) {
        setPaymentTerms((prev) => prev || companyProfile.defaultPaymentTerms || '');
      }
      if (companyProfile.defaultValidityDays) {
        setValidity(`${companyProfile.defaultValidityDays} dias corridos`);
      }
    }
  }, [companyProfile]);

  const remainingGenerations = account
    ? Math.max(0, account.generationLimit - account.generationsUsed)
    : 0;
  const planBlockReason = getPlanBlockReason(account, isSuperAdmin);

  const cleanDeliverables = deliverables.map((d) => d.trim()).filter(Boolean);

  const validateStep = (targetStep: 1 | 2 | 3): string | null => {
    if (targetStep >= 1) {
      if (!providerCompany.trim()) return 'Informe o nome da empresa prestadora.';
      if (!clientName.trim()) return 'Informe o nome do cliente.';
      if (!serviceName.trim()) return 'Informe o nome do serviço.';
      if (!serviceDescription.trim()) return 'Descreva o serviço que será ofertado.';
    }
    if (targetStep >= 2) {
      if (!objective.trim()) return 'Informe o objetivo da proposta.';
      if (cleanDeliverables.length === 0) {
        return 'Adicione pelo menos um entregável na lista.';
      }
    }
    if (targetStep >= 3) {
      const parsedPrice = parsePriceBRL(priceInput);
      if (Number.isNaN(parsedPrice)) {
        return 'Informe um valor válido em reais (entre R$ 0,00 e R$ 100.000.000,00).';
      }
      if (!deadline.trim()) return 'Informe o prazo de execução.';
      if (!paymentTerms.trim()) return 'Informe as condições de pagamento.';
      if (!validity.trim()) return 'Informe a validade da proposta.';
    }
    return null;
  };

  const handleNext = () => {
    const err = validateStep(step);
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg(null);
    setStep((prev) => (prev === 1 ? 2 : 3));
  };

  const addDeliverable = () => {
    if (deliverables.length >= 25) return;
    setDeliverables((prev) => [...prev, '']);
  };

  const updateDeliverable = (index: number, value: string) => {
    setDeliverables((prev) => prev.map((item, i) => (i === index ? value : item)));
  };

  const removeDeliverable = (index: number) => {
    if (deliverables.length <= 1) {
      setDeliverables(['']);
      return;
    }
    setDeliverables((prev) => prev.filter((_, i) => i !== index));
  };

  const buildInputPayload = (): ProposalInput => ({
    providerCompany: providerCompany.trim(),
    providerContact: providerContact.trim(),
    clientName: clientName.trim(),
    clientCompany: clientCompany.trim(),
    serviceName: serviceName.trim(),
    serviceDescription: serviceDescription.trim(),
    deliverables: cleanDeliverables,
    objective: objective.trim(),
    priceBRL: parsePriceBRL(priceInput) || 0,
    deadline: deadline.trim(),
    paymentTerms: paymentTerms.trim(),
    validity: validity.trim(),
    notes: notes.trim(),
    tone,
  });

  const handleSaveManualDraft = async () => {
    if (submittingRef.current) return;
    const err = validateStep(3);
    if (err) {
      setErrorMsg(err);
      return;
    }

    submittingRef.current = true;
    setErrorMsg(null);
    setSavingDraft(true);
    try {
      const input = buildInputPayload();
      const emptySections: ProposalSections = {
        coverSubtitle: `${input.serviceName} para ${input.clientName}`.slice(0, 300),
        companyPresentation: (companyProfile?.aboutSummary || input.providerCompany).slice(0, 3000),
        contextAndObjective: input.objective.slice(0, 3000),
        solutionDescription: input.serviceDescription.slice(0, 4000),
        scopeNarrative: 'Entregáveis previstos para o escopo deste projeto:',
        investmentNotes: `Investimento total: ${formatCurrencyBRL(input.priceBRL)}.`,
        timelineNotes: `Prazo de execução: ${input.deadline}.`,
        commercialConditions: `Condições de pagamento: ${input.paymentTerms}. Validade: ${input.validity}.`,
        nextSteps: 'Após aprovação formal, iniciaremos o alinhamento inicial do projeto.',
        companyContacts: (input.providerContact || input.providerCompany).slice(0, 1500),
      };
      const emptyMessages: ProposalMessages = {
        whatsappSend: `Olá, ${input.clientName}! Segue a proposta comercial de ${input.providerCompany} referente a ${input.serviceName}, no valor de ${formatCurrencyBRL(input.priceBRL)} com validade de ${input.validity}.`,
        politeFollowUp: `Olá, ${input.clientName}! Gostaria de confirmar se você conseguiu analisar a proposta de ${input.serviceName} e se posso esclarecer alguma dúvida.`,
        negotiationResume: `Olá, ${input.clientName}! Como a validade da proposta de ${input.serviceName} está próxima, fico à disposição para alinharmos os próximos passos.`,
      };

      const id = await createProposal(user.uid, {
        status: 'rascunho',
        input,
        sections: emptySections,
        messages: emptyMessages,
        aiGenerated: false,
        aiModel: 'manual',
      });
      onCreated(id);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Erro ao salvar rascunho.');
    } finally {
      submittingRef.current = false;
      setSavingDraft(false);
    }
  };

  const handleGenerateWithAI = async () => {
    if (submittingRef.current) return;

    const err = validateStep(3);
    if (err) {
      setErrorMsg(err);
      return;
    }

    if (planBlockReason) {
      setErrorMsg(planBlockReason);
      return;
    }

    if (health && !health.geminiConfigured) {
      setErrorMsg(
        'A integração Gemini no servidor ainda está pendente (GEMINI_API_KEY não configurada). Você pode salvar como rascunho manual.'
      );
      return;
    }

    submittingRef.current = true;
    setErrorMsg(null);
    setGenerating(true);

    try {
      const idToken = await user.getIdToken();
      const input = buildInputPayload();

      const res = await fetch('/api/proposals/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          ...input,
          companyAbout: companyProfile?.aboutSummary || '',
        }),
      });

      const payload = (await res.json()) as {
        sections?: ProposalSections;
        messages?: ProposalMessages;
        model?: string;
        error?: string;
      };

      if (!res.ok || !payload.sections || !payload.messages) {
        throw new Error(payload.error || 'Falha ao gerar proposta com inteligência artificial.');
      }

      const id = await createProposal(user.uid, {
        status: 'gerada',
        input,
        sections: payload.sections,
        messages: payload.messages,
        aiGenerated: true,
        aiModel: payload.model || 'gemini-4-hydrogen',
      });

      onCreated(id);
    } catch (e) {
      idempotencyKeyRef.current = generateSafeId('idem');
      setErrorMsg(e instanceof Error ? e.message : 'Erro inesperado durante a geração.');
    } finally {
      submittingRef.current = false;
      setGenerating(false);
    }
  };

  const parsedPricePreview = parsePriceBRL(priceInput);

  return (
    <div className="max-w-4xl mx-auto">
      {/* Cabeçalho do Assistente */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar ao painel
          </button>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Nova Proposta Comercial
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Preencha os dados comerciais exatos. A IA redige a narrativa preservando fielmente seus números, escopo e condições.
          </p>
        </div>

        <div className="text-right">
          <p className="text-xs text-slate-500">Saldo de gerações IA</p>
          <p className="text-lg font-semibold font-mono-tabular text-slate-900">
            {account ? `${remainingGenerations} / ${account.generationLimit}` : '—'}
          </p>
        </div>
      </div>

      {/* Aviso de Plano Bloqueado / Expirado */}
      {planBlockReason && (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-3 text-sm text-amber-900">
          <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Geração com IA indisponível para esta conta</p>
            <p className="text-amber-800 mt-0.5">
              {planBlockReason} Você ainda pode preencher e salvar como rascunho manual.
            </p>
          </div>
        </div>
      )}

      {/* Aviso se Gemini pendente */}
      {health && !health.geminiConfigured && (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-3 text-sm text-amber-900">
          <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Integração Gemini pendente no servidor</p>
            <p className="text-amber-800 mt-0.5">
              A variável <code className="font-mono text-xs">GEMINI_API_KEY</code> não foi detectada no servidor. A geração automática retornará erro até que seja configurada; o salvamento como rascunho manual funciona normalmente.
            </p>
          </div>
        </div>
      )}

      {/* Indicador de Etapas */}
      <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-lg mb-8">
        {[
          { num: 1 as const, label: '01. Partes e Serviço' },
          { num: 2 as const, label: '02. Objetivo e Entregáveis' },
          { num: 3 as const, label: '03. Valores e Tom' },
        ].map((item) => (
          <button
            key={item.num}
            type="button"
            onClick={() => {
              if (item.num < step) {
                setErrorMsg(null);
                setStep(item.num);
              }
            }}
            className={`px-2 sm:px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors truncate ${
              step === item.num
                ? 'bg-white text-slate-900 shadow-xs'
                : item.num < step
                ? 'text-blue-700 hover:bg-white/60'
                : 'text-slate-500 cursor-default'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3 text-sm text-red-800">
          <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Formulário por Etapa */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-8">
        {step === 1 && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  Nome da empresa prestadora *
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={providerCompany}
                  onChange={(e) => setProviderCompany(e.target.value)}
                  placeholder="Ex.: Flow Genius Automação"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  Contato comercial da prestadora
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={providerContact}
                  onChange={(e) => setProviderContact(e.target.value)}
                  placeholder="Ex.: contato@empresa.com.br · (41) 99999-0000"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>
            </div>

            <hr className="border-slate-200" />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  Nome do cliente *
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Ex.: Mariana Alencar"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  Empresa do cliente (opcional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={clientCompany}
                  onChange={(e) => setClientCompany(e.target.value)}
                  placeholder="Ex.: Alencar Logística Ltda."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                Nome do serviço *
              </label>
              <input
                type="text"
                maxLength={140}
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                placeholder="Ex.: Implantação de Agente de IA para Atendimento e CRM"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium text-slate-800">
                  Descrição técnica/comercial do serviço *
                </label>
                <span className="text-xs font-mono-tabular text-slate-400">
                  {serviceDescription.length}/2500
                </span>
              </div>
              <textarea
                rows={4}
                maxLength={2500}
                value={serviceDescription}
                onChange={(e) => setServiceDescription(e.target.value)}
                placeholder="Explique o que será executado, quais ferramentas ou etapas fazem parte da entrega e como o serviço funciona na prática."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium text-slate-800">
                  Objetivo da proposta *
                </label>
                <span className="text-xs font-mono-tabular text-slate-400">
                  {objective.length}/2000
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={2000}
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Qual problema do cliente este projeto resolve e qual resultado operacional se espera organizar?"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-medium text-slate-800">
                  Lista de entregáveis * ({cleanDeliverables.length}/25)
                </label>
                <button
                  type="button"
                  onClick={addDeliverable}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar entregável
                </button>
              </div>
              <p className="text-xs text-slate-500 mb-3">
                Cada item abaixo será preservado literalmente no documento final sem acréscimos inventados.
              </p>

              <div className="space-y-2.5">
                {deliverables.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="w-6 text-xs font-mono-tabular text-slate-400 text-right shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <input
                      type="text"
                      maxLength={220}
                      value={item}
                      onChange={(e) => updateDeliverable(idx, e.target.value)}
                      placeholder="Ex.: Integração bidirecional com CRM e webhook de leads"
                      className="flex-1 min-w-0 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                    />
                    <button
                      type="button"
                      onClick={() => removeDeliverable(idx)}
                      aria-label="Remover entregável"
                      className="p-2 text-slate-400 hover:text-red-700 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  Valor em reais (R$) *
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  maxLength={32}
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  placeholder="Ex.: 14800,00 ou 14.800,50"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
                {!Number.isNaN(parsedPricePreview) && priceInput.trim() !== '' && (
                  <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
                    Valor confirmado: {formatCurrencyBRL(parsedPricePreview)}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  Prazo de execução *
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  placeholder="Ex.: 25 dias úteis após kickoff"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  Condições de pagamento *
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                  placeholder="Ex.: 50% na aprovação e 50% na entrega"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  Validade da proposta *
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={validity}
                  onChange={(e) => setValidity(e.target.value)}
                  placeholder="Ex.: 15 dias corridos"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium text-slate-800">
                  Observações opcionais
                </label>
                <span className="text-xs font-mono-tabular text-slate-400">
                  {notes.length}/1500
                </span>
              </div>
              <textarea
                rows={2}
                maxLength={1500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: Custos de APIs terceiras ou licenças externas são contratados diretamente pelo cliente."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 mb-2">
                Tom de comunicação *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(['profissional', 'consultivo', 'objetivo'] as ProposalTone[]).map((t) => {
                  const active = tone === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTone(t)}
                      className={`text-left p-4 rounded-lg border transition-colors ${
                        active
                          ? 'border-blue-700 bg-blue-50/50'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-slate-900">
                          {TONE_LABELS[t].title}
                        </span>
                        {active && <Check className="w-4 h-4 text-blue-700" />}
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        {TONE_LABELS[t].description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Rodapé de Navegação */}
        <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              disabled={generating || savingDraft}
              onClick={() => {
                setErrorMsg(null);
                setStep((prev) => (prev === 3 ? 2 : 1));
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Etapa anterior
            </button>
          ) : (
            <div />
          )}

          <div className="flex flex-wrap items-center gap-3">
            {step < 3 ? (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
              >
                Continuar
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={generating || savingDraft}
                  onClick={handleSaveManualDraft}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {savingDraft && <Loader2 className="w-4 h-4 animate-spin" />}
                  Salvar rascunho manual
                </button>
                <button
                  type="button"
                  disabled={generating || savingDraft || Boolean(planBlockReason)}
                  onClick={handleGenerateWithAI}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Redigindo com IA...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Gerar proposta com IA
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
