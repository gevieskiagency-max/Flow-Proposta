import React, { useState } from 'react';
import {
  Building2,
  Calendar,
  Check,
  Clock,
  CreditCard,
  FileText,
  Mail,
} from 'lucide-react';
import {
  formatCurrencyBRL,
  formatDateBR,
  STATUS_LABELS,
  TONE_LABELS,
  type Proposal,
} from '../types/proposal';

interface ProposalDocumentProps {
  proposal: Proposal;
  compact?: boolean;
}

const COVER_IMAGE_URL = '/src/assets/images/proposal_cover_editorial_1795824787383.jpg';

export const ProposalDocument: React.FC<ProposalDocumentProps> = ({
  proposal,
  compact = false,
}) => {
  const [coverImgError, setCoverImgError] = useState(false);
  const { input, sections } = proposal;

  return (
    <article
      className={`bg-white border border-slate-200 rounded-xl overflow-hidden text-slate-900 print-only-container break-words ${
        compact ? 'text-sm' : ''
      }`}
    >
      {/* 01. Capa Profissional */}
      <header className="relative bg-slate-950 text-white overflow-hidden print-break-avoid print-cover-header">
        {!coverImgError ? (
          <img
            src={COVER_IMAGE_URL}
            alt={`Capa executiva da proposta de ${input.providerCompany}`}
            referrerPolicy="no-referrer"
            onError={() => setCoverImgError(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-30 print-cover-bg"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 print-cover-bg"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/80 to-slate-950/60 print-cover-bg"
        />

        <div className={`relative z-10 ${compact ? 'p-6 sm:p-8' : 'p-6 sm:p-10 md:p-12'}`}>
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 sm:pb-8 border-b border-white/15 print-cover-divider">
            <div>
              <p className="text-xs font-medium tracking-wider text-blue-300 uppercase print-cover-accent">
                Proposta Comercial
              </p>
              <p className="text-base font-semibold text-white mt-1 print-cover-strong">
                {input.providerCompany}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono-tabular print-cover-muted">
              <span>{formatDateBR(proposal.updatedAt || proposal.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <span>Validade: {input.validity}</span>
              <span aria-hidden="true">·</span>
              <span>{STATUS_LABELS[proposal.status].label}</span>
            </div>
          </div>

          <div className="pt-7 pb-4 max-w-3xl">
            <h1
              className={`font-display font-bold tracking-tight text-white text-balance print-cover-title ${
                compact ? 'text-2xl sm:text-3xl' : 'text-2xl sm:text-3xl md:text-4xl'
              }`}
            >
              {input.serviceName}
            </h1>
            {sections.coverSubtitle && (
              <p className="mt-3 text-slate-200 text-sm sm:text-base md:text-lg leading-relaxed max-w-2xl print-cover-muted">
                {sections.coverSubtitle}
              </p>
            )}
          </div>

          <div className="mt-8 pt-6 border-t border-white/15 print-cover-divider grid grid-cols-1 sm:grid-cols-3 gap-6 text-sm">
            <div>
              <p className="text-xs text-slate-400 print-cover-muted">Preparado para</p>
              <p className="font-medium text-white mt-1 print-cover-strong">
                {input.clientName}
              </p>
              {input.clientCompany && (
                <p className="text-xs text-slate-300 mt-0.5 print-cover-muted">
                  {input.clientCompany}
                </p>
              )}
            </div>
            <div>
              <p className="text-xs text-slate-400 print-cover-muted">Investimento Total</p>
              <p className="font-mono-tabular font-semibold text-white text-base mt-1 print-cover-strong">
                {formatCurrencyBRL(input.priceBRL)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400 print-cover-muted">Prazo de Execução</p>
              <p className="font-medium text-white mt-1 print-cover-strong">
                {input.deadline}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Corpo da Proposta */}
      <div className={`${compact ? 'p-6 sm:p-8 space-y-8' : 'p-6 sm:p-10 md:p-12 space-y-10'}`}>
        {/* 02. Apresentação da Empresa */}
        {sections.companyPresentation && (
          <section className="print-break-avoid">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
              <Building2 className="w-3.5 h-3.5 text-blue-700" />
              <span>01. Apresentação da Empresa</span>
            </div>
            <h2 className="text-xl font-semibold text-slate-900 mb-3">
              Sobre a {input.providerCompany}
            </h2>
            <p className="text-slate-700 leading-relaxed whitespace-pre-line">
              {sections.companyPresentation}
            </p>
          </section>
        )}

        <hr className="border-slate-200" />

        {/* 03. Contexto e Objetivo */}
        {sections.contextAndObjective && (
          <section className="print-break-avoid">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
              <FileText className="w-3.5 h-3.5 text-blue-700" />
              <span>02. Contexto e Objetivo</span>
            </div>
            <h2 className="text-xl font-semibold text-slate-900 mb-3">
              Alinhamento do Projeto
            </h2>
            <p className="text-slate-700 leading-relaxed whitespace-pre-line">
              {sections.contextAndObjective}
            </p>
          </section>
        )}

        {/* 04. Descrição da Solução */}
        {sections.solutionDescription && (
          <section className="print-break-avoid">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
              <span>03. Descrição da Solução</span>
            </div>
            <h2 className="text-xl font-semibold text-slate-900 mb-3">
              Abordagem Técnica e Funcional
            </h2>
            <p className="text-slate-700 leading-relaxed whitespace-pre-line">
              {sections.solutionDescription}
            </p>
          </section>
        )}

        <hr className="border-slate-200" />

        {/* 05. Escopo e Entregáveis */}
        <section className="print-break-avoid">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-slate-500">
              04. Escopo e Entregáveis
            </span>
            <span className="text-xs text-slate-500">
              Escopo confirmado · {input.deliverables.length}{' '}
              {input.deliverables.length === 1 ? 'entrega' : 'entregas'}
            </span>
          </div>
          <h2 className="text-xl font-semibold text-slate-900 mb-3">
            Entregáveis Previstos
          </h2>
          {sections.scopeNarrative && (
            <p className="text-slate-700 leading-relaxed mb-5 whitespace-pre-line">
              {sections.scopeNarrative}
            </p>
          )}
          <div className="bg-slate-50 border border-slate-200 rounded-lg divide-y divide-slate-200">
            {input.deliverables.map((item, idx) => (
              <div key={`${idx}-${item}`} className="flex items-start gap-3 px-4 py-3">
                <Check className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                <span className="text-sm text-slate-800 leading-relaxed">{item}</span>
              </div>
            ))}
          </div>
        </section>

        <hr className="border-slate-200" />

        {/* 06 & 07. Investimento e Prazo */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6 print-break-avoid">
          <div className="border border-slate-200 rounded-lg p-6 bg-slate-50/70">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
              <CreditCard className="w-3.5 h-3.5 text-blue-700" />
              <span>05. Investimento · Valor Fixo</span>
            </div>
            <p className="font-mono-tabular text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
              {formatCurrencyBRL(input.priceBRL)}
            </p>
            {sections.investmentNotes && (
              <p className="text-sm text-slate-600 leading-relaxed mt-3 whitespace-pre-line">
                {sections.investmentNotes}
              </p>
            )}
          </div>

          <div className="border border-slate-200 rounded-lg p-6 bg-slate-50/70">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
              <Clock className="w-3.5 h-3.5 text-blue-700" />
              <span>06. Prazo de Execução · Prazo Fixo</span>
            </div>
            <p className="text-xl sm:text-2xl font-semibold text-slate-900 mt-1">
              {input.deadline}
            </p>
            {sections.timelineNotes && (
              <p className="text-sm text-slate-600 leading-relaxed mt-3 whitespace-pre-line">
                {sections.timelineNotes}
              </p>
            )}
          </div>
        </section>

        {/* 08. Condições Comerciais */}
        <section className="print-break-avoid">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
            <Calendar className="w-3.5 h-3.5 text-blue-700" />
            <span>07. Condições Comerciais</span>
          </div>
          <h2 className="text-xl font-semibold text-slate-900 mb-4">
            Pagamento, Validade e Termos
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4 p-4 bg-slate-50 border border-slate-200 rounded-lg text-sm">
            <div>
              <p className="text-xs text-slate-500">Condições de pagamento</p>
              <p className="font-medium text-slate-900 mt-1">{input.paymentTerms}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Validade da proposta</p>
              <p className="font-medium text-slate-900 mt-1">{input.validity}</p>
            </div>
            {input.notes && (
              <div className="sm:col-span-2 pt-3 border-t border-slate-200">
                <p className="text-xs text-slate-500">Observações comerciais</p>
                <p className="text-slate-700 mt-1 whitespace-pre-line">{input.notes}</p>
              </div>
            )}
          </div>

          {sections.commercialConditions && (
            <p className="text-slate-700 leading-relaxed whitespace-pre-line">
              {sections.commercialConditions}
            </p>
          )}
        </section>

        <hr className="border-slate-200" />

        {/* 09 & 10. Próximos Passos e Contatos */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-8 print-break-avoid">
          <div>
            <p className="text-xs font-medium text-slate-500 mb-2">08. Próximos Passos</p>
            <h2 className="text-lg font-semibold text-slate-900 mb-2">
              Aprovação e Início
            </h2>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {sections.nextSteps}
            </p>
          </div>

          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
              <Mail className="w-3.5 h-3.5 text-blue-700" />
              <span>09. Contatos da Empresa</span>
            </div>
            <h2 className="text-lg font-semibold text-slate-900 mb-2">
              {input.providerCompany}
            </h2>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {sections.companyContacts || input.providerContact || input.providerCompany}
            </p>
          </div>
        </section>

        {/* Rodapé discreto do documento */}
        <footer className="pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            Documento gerado no Flow Propostas · Tom {TONE_LABELS[input.tone].title}
          </span>
          <span className="font-mono-tabular">ID {proposal.id}</span>
        </footer>
      </div>
    </article>
  );
};
