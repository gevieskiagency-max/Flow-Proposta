import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  Eye,
  Loader2,
  MessageSquare,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  formatCurrencyBRL,
  getPlanBlockReason,
  STATUS_LABELS,
  TONE_LABELS,
  type AppHealth,
  type CompanyProfile,
  type Proposal,
  type ProposalInput,
  type ProposalMessages,
  type ProposalSections,
  type ProposalStatus,
  type ProposalTone,
  type UserAccount,
} from '../types/proposal';
import { generateSafeId, updateProposal } from '../services/firestoreService';
import { ProposalDocument } from './ProposalDocument';

interface ProposalEditorProps {
  user: User;
  account: UserAccount | null;
  isSuperAdmin?: boolean;
  companyProfile: CompanyProfile | null;
  health: AppHealth | null;
  proposal: Proposal;
  onBack: () => void;
}

type EditorTab = 'preview' | 'edit' | 'messages';

const SECTION_FIELDS: Array<{
  key: keyof ProposalSections;
  label: string;
  rows: number;
  maxLength: number;
}> = [
  { key: 'coverSubtitle', label: 'Subtítulo da Capa', rows: 2, maxLength: 300 },
  { key: 'companyPresentation', label: 'Apresentação da Empresa', rows: 4, maxLength: 3000 },
  { key: 'contextAndObjective', label: 'Contexto e Objetivo', rows: 4, maxLength: 3000 },
  { key: 'solutionDescription', label: 'Descrição da Solução', rows: 5, maxLength: 4000 },
  { key: 'scopeNarrative', label: 'Introdução do Escopo e Entregáveis', rows: 3, maxLength: 4000 },
  { key: 'investmentNotes', label: 'Observações sobre Investimento', rows: 3, maxLength: 2000 },
  { key: 'timelineNotes', label: 'Detalhamento de Prazo', rows: 3, maxLength: 2000 },
  { key: 'commercialConditions', label: 'Redação das Condições Comerciais', rows: 4, maxLength: 2500 },
  { key: 'nextSteps', label: 'Próximos Passos', rows: 3, maxLength: 2500 },
  { key: 'companyContacts', label: 'Contatos da Empresa', rows: 3, maxLength: 1500 },
];

export const ProposalEditor: React.FC<ProposalEditorProps> = ({
  user,
  account,
  isSuperAdmin = false,
  companyProfile,
  health,
  proposal,
  onBack,
}) => {
  const [activeTab, setActiveTab] = useState<EditorTab>('preview');
  const [status, setStatus] = useState<ProposalStatus>(proposal.status);
  const [input, setInput] = useState<ProposalInput>(proposal.input);
  const [sections, setSections] = useState<ProposalSections>(proposal.sections);
  const [messages, setMessages] = useState<ProposalMessages>(proposal.messages);
  const [aiGenerated, setAiGenerated] = useState<boolean>(proposal.aiGenerated);
  const [aiModel, setAiModel] = useState<string>(proposal.aiModel);

  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [confirmRegenerateOpen, setConfirmRegenerateOpen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const regeneratingRef = useRef(false);

  const [copiedKey, setCopiedKey] = useState<keyof ProposalMessages | null>(null);

  useEffect(() => {
    setStatus(proposal.status);
    setInput(proposal.input);
    setSections(proposal.sections);
    setMessages(proposal.messages);
    setAiGenerated(proposal.aiGenerated);
    setAiModel(proposal.aiModel);
    setDirty(false);
  }, [proposal.id]);

  const draftProposal: Proposal = {
    ...proposal,
    status,
    input,
    sections,
    messages,
    aiGenerated,
    aiModel,
  };

  const remainingGenerations = account
    ? Math.max(0, account.generationLimit - account.generationsUsed)
    : 0;
  const planBlockReason = getPlanBlockReason(account, isSuperAdmin);

  const handleSave = async () => {
    if (!input.providerCompany.trim() || !input.clientName.trim() || !input.serviceName.trim()) {
      setErrorMsg('Empresa prestadora, cliente e nome do serviço são obrigatórios.');
      return;
    }
    if (input.deliverables.filter((d) => d.trim().length > 0).length === 0) {
      setErrorMsg('Mantenha pelo menos um entregável válido na proposta.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setSaveSuccess(null);
    try {
      await updateProposal(proposal.id, {
        status,
        input,
        sections,
        messages,
        aiGenerated,
        aiModel,
      });
      setDirty(false);
      setSaveSuccess('Alterações salvas com segurança.');
      setTimeout(() => setSaveSuccess(null), 3500);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Erro ao salvar alterações.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateConfirmed = async () => {
    if (regeneratingRef.current) return;

    if (planBlockReason) {
      setConfirmRegenerateOpen(false);
      setErrorMsg(planBlockReason);
      return;
    }

    if (health && !health.geminiConfigured) {
      setConfirmRegenerateOpen(false);
      setErrorMsg('Integração Gemini pendente no servidor (GEMINI_API_KEY não configurada).');
      return;
    }

    regeneratingRef.current = true;
    setRegenerating(true);
    setErrorMsg(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/proposals/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Idempotency-Key': generateSafeId('regen'),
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
        throw new Error(payload.error || 'Falha ao regenerar textos com IA.');
      }

      const nextSections = payload.sections;
      const nextMessages = payload.messages;
      const nextModel = payload.model || 'gemini-4-hydrogen';

      setSections(nextSections);
      setMessages(nextMessages);
      setAiGenerated(true);
      setAiModel(nextModel);

      await updateProposal(proposal.id, {
        status: status === 'rascunho' ? 'gerada' : status,
        input,
        sections: nextSections,
        messages: nextMessages,
        aiGenerated: true,
        aiModel: nextModel,
      });

      if (status === 'rascunho') setStatus('gerada');
      setDirty(false);
      setConfirmRegenerateOpen(false);
      setSaveSuccess('Proposta regenerada e salva com sucesso.');
      setTimeout(() => setSaveSuccess(null), 3500);
    } catch (e) {
      setConfirmRegenerateOpen(false);
      setErrorMsg(e instanceof Error ? e.message : 'Erro ao regenerar proposta.');
    } finally {
      regeneratingRef.current = false;
      setRegenerating(false);
    }
  };

  const handlePrintPDF = () => {
    setActiveTab('preview');
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleCopyMessage = async (key: keyof ProposalMessages, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      setErrorMsg('Não foi possível copiar para a área de transferência.');
    }
  };

  const updateInputField = <K extends keyof ProposalInput>(
    field: K,
    value: ProposalInput[K]
  ) => {
    setInput((prev) => ({ ...prev, [field]: value }));
    setDirty(true);
  };

  const updateSectionField = (field: keyof ProposalSections, value: string) => {
    setSections((prev) => ({ ...prev, [field]: value }));
    setDirty(true);
  };

  const updateMessageField = (field: keyof ProposalMessages, value: string) => {
    setMessages((prev) => ({ ...prev, [field]: value }));
    setDirty(true);
  };

  return (
    <div className="max-w-6xl mx-auto">
      {/* Barra de Ferramentas do Editor (oculta na impressão) */}
      <div className="no-print mb-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
                {input.serviceName}
              </h1>
              <p className="text-xs text-slate-500 truncate">
                {input.clientName}
                {input.clientCompany ? ` · ${input.clientCompany}` : ''} ·{' '}
                <span className="font-mono-tabular">
                  {formatCurrencyBRL(input.priceBRL)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Status da proposta"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as ProposalStatus);
                setDirty(true);
              }}
              className="px-3 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            >
              {(Object.keys(STATUS_LABELS) as ProposalStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st].label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setConfirmRegenerateOpen(true)}
              disabled={regenerating || Boolean(planBlockReason)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              Regenerar com IA
            </button>

            <button
              type="button"
              onClick={handlePrintPDF}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Exportar PDF
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {dirty ? 'Salvar alterações' : 'Salvo'}
            </button>
          </div>
        </div>

        {/* Feedback de erro / sucesso */}
        {errorMsg && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2.5 text-sm text-red-800">
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {saveSuccess && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2.5 text-sm text-emerald-800">
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{saveSuccess}</span>
          </div>
        )}

        {/* Abas do Workspace (responsivas em mobile) */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('preview')}
            className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'preview'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Eye className="w-4 h-4" />
            Visualizar Documento
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('edit')}
            className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'edit'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Edit3 className="w-4 h-4" />
            Editar Dados e Textos
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('messages')}
            className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'messages'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            Mensagens Comerciais (3)
          </button>
        </div>
      </div>

      {/* Conteúdo das Abas */}
      {activeTab === 'preview' && <ProposalDocument proposal={draftProposal} />}

      {activeTab === 'edit' && (
        <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Coluna Esquerda: Dados Comerciais Fixos */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <p className="text-xs font-medium text-blue-700">Dados Comerciais Fixos</p>
                <h2 className="text-base font-semibold text-slate-900 mt-0.5">
                  Parâmetros Contratuais
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Valores, prazos, entregáveis e condições exibidos nos quadros fixos da proposta.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Empresa prestadora
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={input.providerCompany}
                  onChange={(e) => updateInputField('providerCompany', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cliente
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={input.clientName}
                    onChange={(e) => updateInputField('clientName', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Empresa cliente
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={input.clientCompany || ''}
                    onChange={(e) => updateInputField('clientCompany', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome do serviço
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={input.serviceName}
                  onChange={(e) => updateInputField('serviceName', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Investimento (R$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100000000"
                    step="0.01"
                    value={input.priceBRL}
                    onChange={(e) =>
                      updateInputField(
                        'priceBRL',
                        Math.max(0, Math.min(100000000, Number(e.target.value) || 0))
                      )
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Prazo de execução
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={input.deadline}
                    onChange={(e) => updateInputField('deadline', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Condições de pagamento
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={input.paymentTerms}
                  onChange={(e) => updateInputField('paymentTerms', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Validade
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={input.validity}
                    onChange={(e) => updateInputField('validity', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tom
                  </label>
                  <select
                    value={input.tone}
                    onChange={(e) => updateInputField('tone', e.target.value as ProposalTone)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {(Object.keys(TONE_LABELS) as ProposalTone[]).map((t) => (
                      <option key={t} value={t}>
                        {TONE_LABELS[t].title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Observações comerciais
                </label>
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={input.notes || ''}
                  onChange={(e) => updateInputField('notes', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    Entregáveis fixos ({input.deliverables.length}/25)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (input.deliverables.length >= 25) return;
                      updateInputField('deliverables', [...input.deliverables, 'Novo entregável']);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar
                  </button>
                </div>
                <div className="space-y-2">
                  {input.deliverables.map((deliv, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={220}
                        value={deliv}
                        onChange={(e) => {
                          const next = input.deliverables.map((item, idx) =>
                            idx === i ? e.target.value : item
                          );
                          updateInputField('deliverables', next);
                        }}
                        className="flex-1 min-w-0 px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (input.deliverables.length <= 1) return;
                          updateInputField(
                            'deliverables',
                            input.deliverables.filter((_, idx) => idx !== i)
                          );
                        }}
                        className="p-1.5 text-slate-400 hover:text-red-700 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Coluna Direita: Textos Redigidos */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Textos da Proposta · {aiGenerated ? `Redigido com IA (${aiModel})` : 'Edição manual'}
              </p>
              <h2 className="text-base font-semibold text-slate-900 mt-0.5">
                Seções Narrativas Editáveis
              </h2>
            </div>

            {SECTION_FIELDS.map((field) => (
              <div key={field.key}>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    {field.label}
                  </label>
                  <span className="text-xs font-mono-tabular text-slate-400">
                    {sections[field.key].length}/{field.maxLength}
                  </span>
                </div>
                <textarea
                  rows={field.rows}
                  maxLength={field.maxLength}
                  value={sections[field.key]}
                  onChange={(e) => updateSectionField(field.key, e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm text-slate-800 border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'messages' && (
        <div className="no-print grid grid-cols-1 lg:grid-cols-3 gap-6">
          {(
            [
              {
                key: 'whatsappSend' as const,
                title: '1. Envio da proposta pelo WhatsApp',
                subtitle: 'Mensagem inicial acompanhando o PDF da proposta.',
              },
              {
                key: 'politeFollowUp' as const,
                title: '2. Acompanhamento educado',
                subtitle: 'Contato de follow-up para esclarecer dúvidas após o envio.',
              },
              {
                key: 'negotiationResume' as const,
                title: '3. Retomada de negociação',
                subtitle: 'Abordagem respeitosa próxima ao vencimento da validade.',
              },
            ] as const
          ).map((card) => (
            <div
              key={card.key}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{card.title}</h3>
                    <p className="text-xs text-slate-500 mt-1">{card.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyMessage(card.key, messages[card.key])}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors shrink-0"
                  >
                    {copiedKey === card.key ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar
                      </>
                    )}
                  </button>
                </div>

                <textarea
                  rows={8}
                  maxLength={2000}
                  value={messages[card.key]}
                  onChange={(e) => updateMessageField(card.key, e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm text-slate-800 border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>

              <p className="text-xs text-slate-400 mt-3">
                Você pode editar o texto acima antes de copiar ou salvar na proposta.
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Modal de Confirmação para Regeneração com IA */}
      {confirmRegenerateOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-lg font-semibold text-slate-900">
              Substituir textos da proposta atual?
            </h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Esta ação gerará novos textos e mensagens comerciais usando os dados atuais do formulário e consumirá <span className="font-semibold">1 geração</span> do seu saldo ({remainingGenerations} restantes). Os textos anteriores serão substituídos somente após sua confirmação.
            </p>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={regenerating}
                onClick={() => setConfirmRegenerateOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={regenerating || Boolean(planBlockReason)}
                onClick={handleRegenerateConfirmed}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
              >
                {regenerating && <Loader2 className="w-4 h-4 animate-spin" />}
                Confirmar substituição
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
