export type ProposalTone = 'profissional' | 'consultivo' | 'objetivo';

export type ProposalStatus = 'rascunho' | 'gerada' | 'enviada' | 'aprovada' | 'arquivada';

export type PlanTier = 'mensal';

export type PlanStatus =
  | 'pendente_pagamento'
  | 'ativo'
  | 'atrasado'
  | 'recusado'
  | 'expirado'
  | 'cancelado'
  | 'reembolsado'
  | 'chargeback';

export type AccountStatus = 'ativo' | 'bloqueado';

export type AccessType = 'nenhum' | 'assinatura_cakto' | 'cortesia_teste';

export type InviteStatus = 'none' | 'sent' | 'failed' | 'unconfigured' | 'activated';

export interface ProposalInput {
  providerCompany: string;
  providerContact?: string;
  clientName: string;
  clientCompany?: string;
  serviceName: string;
  serviceDescription: string;
  deliverables: string[];
  objective: string;
  priceBRL: number;
  deadline: string;
  paymentTerms: string;
  validity: string;
  notes?: string;
  tone: ProposalTone;
}

export interface ProposalSections {
  coverSubtitle: string;
  companyPresentation: string;
  contextAndObjective: string;
  solutionDescription: string;
  scopeNarrative: string;
  investmentNotes: string;
  timelineNotes: string;
  commercialConditions: string;
  nextSteps: string;
  companyContacts: string;
}

export interface ProposalMessages {
  whatsappSend: string;
  politeFollowUp: string;
  negotiationResume: string;
}

export interface Proposal {
  id: string;
  ownerId: string;
  status: ProposalStatus;
  input: ProposalInput;
  sections: ProposalSections;
  messages: ProposalMessages;
  aiGenerated: boolean;
  aiModel: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin' | 'super_admin';
  accountStatus?: AccountStatus;
  blockedReason?: string;
  blockedAtMs?: number;
  blockedBy?: string;
  planTier: PlanTier;
  planStatus: PlanStatus;
  accessType?: AccessType;
  courtesyActive?: boolean;
  courtesyExpiresAtMs?: number;
  courtesyReason?: string;
  caktoSubscriptionId?: string;
  caktoCustomerId?: string;
  caktoStatus?: string;
  planExpiresAtMs: number;
  activatedAtMs?: number;
  lastAccessAtMs?: number;
  billingProvider?: string;
  lastCycleId?: string;
  accountActivated?: boolean;
  inviteStatus?: InviteStatus;
  inviteSentAtMs?: number;
  generationsUsed: number;
  generationLimit: number;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface CompanyProfile {
  ownerId: string;
  companyName: string;
  tagline?: string;
  cnpj?: string;
  email?: string;
  phone?: string;
  website?: string;
  cityState?: string;
  aboutSummary?: string;
  defaultTone: ProposalTone;
  defaultValidityDays: number;
  defaultPaymentTerms?: string;
  updatedAt?: Date | null;
}

export interface PlatformSettings {
  defaultGenerationLimit: number;
  maintenanceNotice: string;
  allowNewRegistrations: boolean;
  caktoProductId?: string;
  caktoOfferId?: string;
  updatedAt?: Date | null;
}

export interface AppHealth {
  ok: boolean;
  geminiConfigured: boolean;
  firebaseConfigured: boolean;
  checkoutCaktoUrl: string;
  caktoWebhookConfigured: boolean;
  monthlyGenerationLimit: number;
  subscriptionPriceBRL: number;
  model: string;
}

export interface ProposalMetaRecord {
  id: string;
  ownerId: string;
  status: ProposalStatus;
  aiGenerated: boolean;
  aiModel: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AdminUserSummary {
  uid: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin' | 'super_admin';
  accountStatus: AccountStatus;
  blockedReason: string;
  blockedAtMs: number;
  planTier: PlanTier;
  planStatus: PlanStatus;
  accessType: AccessType;
  courtesyActive: boolean;
  courtesyExpiresAtMs: number;
  courtesyReason: string;
  caktoSubscriptionId: string;
  caktoCustomerId: string;
  caktoStatus: string;
  planExpiresAtMs: number;
  activatedAtMs: number;
  lastAccessAtMs: number;
  billingProvider: string;
  lastCycleId: string;
  accountActivated: boolean;
  inviteStatus: InviteStatus;
  inviteSentAtMs: number;
  generationsUsed: number;
  generationLimit: number;
  proposalCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CaktoEventRecord {
  id: string;
  eventType: string;
  caktoSubscriptionId: string;
  caktoTransactionId: string;
  caktoProductId: string;
  caktoOfferId: string;
  currency: string;
  customerEmail: string;
  cycleId: string;
  amountBRL: number;
  signatureValid: boolean;
  processed: boolean;
  idempotentDuplicate: boolean;
  status: string;
  errorMessage: string;
  rawPayloadJson: string;
  receivedAtMs: number;
}

export interface CaktoReconcileResult {
  ok: boolean;
  checkedAtMs: number;
  caktoApiConfigured: boolean;
  caktoApiStatus: string;
  totalEventsScanned: number;
  totalUsersScanned: number;
  reprocessedCount: number;
  expiredDowngradedCount: number;
  mismatchesFound: Array<{
    uid?: string;
    email: string;
    issue: string;
    actionTaken: string;
  }>;
  summary: string;
}

export interface BillingTransactionRecord {
  id: string;
  uid: string;
  customerEmail: string;
  caktoSubscriptionId: string;
  cycleId: string;
  eventType: string;
  amountBRL: number;
  status: string;
  periodStartMs: number;
  periodEndMs: number;
  createdAtMs: number;
}

export interface CreditLogRecord {
  id: string;
  uid: string;
  targetEmail: string;
  actionType: string;
  delta: number;
  previousLimit: number;
  newLimit: number;
  reason: string;
  actorUid: string;
  actorEmail: string;
  createdAtMs: number;
}

export interface EmailLogRecord {
  id: string;
  uid: string;
  toEmail: string;
  type: string;
  provider: string;
  status: 'sent' | 'failed' | 'unconfigured';
  errorMessage: string;
  actorUid: string;
  createdAtMs: number;
}

export interface AdminAuditLogRecord {
  id: string;
  action: string;
  actorUid: string;
  actorEmail: string;
  targetUid: string;
  targetEmail: string;
  reason: string;
  details: string;
  createdAtMs: number;
}

export interface AdminOverviewMetrics {
  totalUsers: number;
  activeSubscribers: number;
  courtesyUsers: number;
  pendingSubscriptions: number;
  pendingActivationsCount: number;
  canceledSubscriptions: number;
  delinquentSubscriptions: number;
  newSubscriptions30d: number;
  estimatedMRR: number | null;
  mrrStatus: 'cakto_connected' | 'integration_pending';
  totalGenerationsUsed: number;
  integrationFailuresCount: number;
}

export interface AdminIntegrationStatus {
  caktoConnected: boolean;
  checkoutUrlConfigured: boolean;
  caktoWebhookConfigured: boolean;
  webhookUrl: string;
  serviceAccountConfigured: boolean;
  emailServiceConfigured: boolean;
  emailProvider: string;
  geminiConfigured: boolean;
  bootstrapCompleted: boolean;
  bootstrapDisabled: boolean;
}

export interface AdminOverviewResponse {
  metrics: AdminOverviewMetrics;
  integrations: AdminIntegrationStatus;
  settings: {
    defaultGenerationLimit: number;
    maintenanceNotice: string;
    allowNewRegistrations: boolean;
    caktoProductId: string;
    caktoOfferId: string;
  };
  users: AdminUserSummary[];
  caktoEvents: CaktoEventRecord[];
  billingTransactions: BillingTransactionRecord[];
  creditLogs: CreditLogRecord[];
  emailLogs: EmailLogRecord[];
  auditLogs: AdminAuditLogRecord[];
}

export interface AdminUserDetailResponse {
  user: AdminUserSummary;
  proposalCount: number;
  proposalMeta: ProposalMetaRecord[];
  billingTransactions: BillingTransactionRecord[];
  creditLogs: CreditLogRecord[];
  emailLogs: EmailLogRecord[];
  auditLogs: AdminAuditLogRecord[];
}

export const SUBSCRIPTION_PRICE_BRL = 97;
export const DEFAULT_MONTHLY_GENERATION_LIMIT = 50;
export const OFFICIAL_CAKTO_CHECKOUT_URL = 'https://pay.cakto.com.br/3dtrq7v_1383033';

export function getValidatedHttpsUrl(raw?: string | null): string {
  const value = (raw || '').trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

export function parsePriceBRL(raw: string): number {
  const stripped = raw.replace(/R\$\s?/gi, '').replace(/\s+/g, '').trim();
  if (!stripped) return NaN;

  const hasComma = stripped.includes(',');
  const hasDot = stripped.includes('.');

  let normalized = stripped;
  if (hasComma && hasDot) {
    const lastComma = stripped.lastIndexOf(',');
    const lastDot = stripped.lastIndexOf('.');
    if (lastComma > lastDot) {
      normalized = stripped.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = stripped.replace(/,/g, '');
    }
  } else if (hasComma) {
    const commaCount = (stripped.match(/,/g) || []).length;
    if (commaCount > 1) {
      normalized = stripped.replace(/,/g, '');
    } else {
      normalized = stripped.replace(',', '.');
    }
  } else if (hasDot) {
    if (/^\d{1,3}(\.\d{3})+$/.test(stripped)) {
      normalized = stripped.replace(/\./g, '');
    }
  }

  const num = Number(normalized);
  return Number.isFinite(num) && num >= 0 && num <= 100_000_000 ? num : NaN;
}

export function formatDateBR(date?: Date | null): string {
  if (!date) return 'Recente';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeBR(ms?: number | null): string {
  if (!ms || ms <= 0) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function hasActiveCourtesy(account: UserAccount | null): boolean {
  if (!account || !account.courtesyActive) return false;
  if (!account.courtesyExpiresAtMs || account.courtesyExpiresAtMs === 0) return true;
  return account.courtesyExpiresAtMs > Date.now();
}

export function getPlanBlockReason(
  account: UserAccount | null,
  isSuperAdmin = false
): string | null {
  if (!account) return 'Carregando informações da assinatura...';
  if (account.accountStatus === 'bloqueado') {
    return `Acesso bloqueado pela administração${
      account.blockedReason ? `: ${account.blockedReason}` : '.'
    }`;
  }

  if (isSuperAdmin) {
    if (account.generationsUsed >= account.generationLimit) {
      return `Limite técnico de gerações atingido (${account.generationsUsed}/${account.generationLimit}). Ajuste o limite do perfil em Usuários no painel administrativo.`;
    }
    return null;
  }

  const courtesyOk = hasActiveCourtesy(account);
  const canceledWithinPaidPeriod =
    account.planStatus === 'cancelado' &&
    account.planExpiresAtMs > Date.now();

  if (!courtesyOk && !canceledWithinPaidPeriod) {
    if (account.planStatus === 'pendente_pagamento') {
      return 'Assinatura pendente de pagamento. Conclua a assinatura mensal de R$ 97,00 pela Cakto para liberar a geração de propostas com IA.';
    }
    if (account.planStatus === 'cancelado') {
      return `Assinatura cancelada e período já pago encerrado${
        account.planExpiresAtMs > 0 ? ` em ${formatDateBR(new Date(account.planExpiresAtMs))}` : ''
      }. Reative a assinatura mensal para voltar a gerar propostas com IA.`;
    }
    if (account.planStatus === 'atrasado') {
      return 'Pagamento da assinatura mensal em atraso. Regularize pela Cakto para liberar a geração de propostas com IA.';
    }
    if (account.planStatus === 'recusado') {
      return 'O pagamento da assinatura foi recusado. Atualize a forma de pagamento pela Cakto para continuar.';
    }
    if (account.planStatus === 'reembolsado') {
      return 'Assinatura encerrada por reembolso. Para voltar a gerar propostas com IA, realize uma nova assinatura.';
    }
    if (account.planStatus === 'chargeback') {
      return 'Acesso suspenso devido a contestação/chargeback na assinatura.';
    }
    if (account.planStatus === 'expirado') {
      return 'Sua assinatura mensal expirou. Regularize ou renove pela Cakto para continuar gerando com IA.';
    }
    if (account.planExpiresAtMs > 0 && account.planExpiresAtMs <= Date.now()) {
      return `O ciclo da sua assinatura encerrou em ${formatDateBR(
        new Date(account.planExpiresAtMs)
      )}. Aguardando confirmação da renovação mensal.`;
    }
  }

  if (account.generationsUsed >= account.generationLimit) {
    return `Franquia mensal de gerações atingida (${account.generationsUsed}/${account.generationLimit} neste ciclo). A franquia é renovada no próximo ciclo pago confirmado, sem acúmulo.`;
  }
  return null;
}

export const PLAN_TIER_LABELS: Record<PlanTier, string> = {
  mensal: 'Flow Propostas Mensal (R$ 97,00/mês)',
};

export const PLAN_STATUS_LABELS: Record<
  PlanStatus,
  { label: string; colorClass: string }
> = {
  pendente_pagamento: { label: 'Pendente', colorClass: 'text-amber-700' },
  ativo: { label: 'Ativa', colorClass: 'text-emerald-700' },
  atrasado: { label: 'Inadimplente / Atrasado', colorClass: 'text-red-700' },
  recusado: { label: 'Pagamento recusado', colorClass: 'text-red-700' },
  expirado: { label: 'Expirada', colorClass: 'text-red-700' },
  cancelado: { label: 'Cancelada', colorClass: 'text-red-700' },
  reembolsado: { label: 'Reembolsada', colorClass: 'text-red-700' },
  chargeback: { label: 'Chargeback', colorClass: 'text-red-700' },
};

export const TONE_LABELS: Record<ProposalTone, { title: string; description: string }> = {
  profissional: {
    title: 'Profissional',
    description: 'Linguagem executiva, formalidade equilibrada e rigor contratual.',
  },
  consultivo: {
    title: 'Consultivo',
    description: 'Abordagem estratégica, foco no contexto de negócio e parceria.',
  },
  objetivo: {
    title: 'Objetivo',
    description: 'Comunicação direta, enxuta e orientada a decisão rápida.',
  },
};

export const STATUS_LABELS: Record<ProposalStatus, { label: string; colorClass: string }> = {
  rascunho: { label: 'Rascunho', colorClass: 'text-slate-600' },
  gerada: { label: 'Gerada', colorClass: 'text-blue-700' },
  enviada: { label: 'Enviada', colorClass: 'text-amber-700' },
  aprovada: { label: 'Aprovada', colorClass: 'text-emerald-700' },
  arquivada: { label: 'Arquivada', colorClass: 'text-slate-400' },
};

export const DEMO_SCENARIOS: Array<{
  id: string;
  label: string;
  proposal: Proposal;
}> = [
  {
    id: 'automacao-ia',
    label: 'Automação IA + CRM',
    proposal: {
      id: 'demo-flow-genius-01',
      ownerId: 'demo',
      status: 'gerada',
      aiGenerated: true,
      aiModel: 'gemini-4-hydrogen',
      createdAt: new Date('2026-11-20T10:00:00Z'),
      updatedAt: new Date('2026-11-20T10:00:00Z'),
      input: {
        providerCompany: 'Flow Genius',
        providerContact: 'contato@flowgenius.com.br · Curitiba, PR',
        clientName: 'Mariana Alencar',
        clientCompany: 'Alencar Logística & Distribuição',
        serviceName: 'Automação de Atendimento Comercial e Triagem com IA',
        serviceDescription:
          'Implantação de agente inteligente integrado ao WhatsApp Business e CRM para qualificação inicial de leads, agendamento automático e envio de resumos estruturados para a equipe comercial.',
        deliverables: [
          'Mapeamento do funil comercial e regras de qualificação',
          'Agente de IA configurado com base de conhecimento da empresa',
          'Integração bidirecional com WhatsApp Business API e CRM',
          'Painel de acompanhamento de atendimentos e handoff humano',
          'Treinamento da equipe comercial e documentação operacional',
        ],
        objective:
          'Padronizar o primeiro atendimento comercial, reduzir o tempo de resposta fora do horário comercial e organizar o registro de oportunidades no CRM.',
        priceBRL: 14800,
        deadline: '25 dias úteis após kickoff',
        paymentTerms: '50% na aprovação da proposta e 50% na entrega em produção',
        validity: '15 dias corridos',
        notes:
          'Custos mensais de API oficial do WhatsApp e provedor de modelo são faturados diretamente ao cliente conforme consumo.',
        tone: 'consultivo',
      },
      sections: {
        coverSubtitle: 'Estruturação de atendimento inteligente e integração comercial sob medida',
        companyPresentation:
          'A Flow Genius é especializada em inteligência artificial aplicada, automação de processos e sistemas para empresas. Atuamos na construção de fluxos confiáveis que conectam atendimento, operação e CRM com foco em previsibilidade e controle.',
        contextAndObjective:
          'Esta proposta foi elaborada para Mariana Alencar (Alencar Logística & Distribuição) com o objetivo de padronizar o primeiro atendimento comercial, reduzir o tempo de resposta fora do horário comercial e organizar o registro de oportunidades no CRM.',
        solutionDescription:
          'A solução contempla a implantação de um agente inteligente integrado ao WhatsApp Business e ao CRM utilizado pela operação. O fluxo realiza a triagem inicial, coleta dados essenciais do contato, responde dúvidas recorrentes com base validada e transfere a conversa para um consultor humano com resumo estruturado.',
        scopeNarrative:
          'Todas as entregas estão organizadas em etapas sequenciais para garantir validação técnica antes da entrada em produção, preservando integralmente o escopo acordado abaixo:',
        investmentNotes:
          'O investimento total contempla integralmente as atividades de arquitetura, configuração, integrações, testes assistidos e treinamento previstos nesta proposta.',
        timelineNotes:
          'O cronograma de execução previsto é de 25 dias úteis após kickoff, distribuído entre diagnóstico de fluxo, construção das integrações, validação assistida e entrada em produção.',
        commercialConditions:
          'Condições de pagamento: 50% na aprovação da proposta e 50% na entrega em produção. Esta proposta possui validade de 15 dias corridos a partir da data de emissão. Observação: custos mensais de API oficial do WhatsApp e provedor de modelo são faturados diretamente ao cliente conforme consumo.',
        nextSteps:
          'Para iniciarmos o projeto, basta confirmar a aprovação formal desta proposta por e-mail ou WhatsApp para emissão do termo de início, realização do pagamento da primeira parcela e agendamento da reunião de kickoff.',
        companyContacts:
          'Flow Genius · Inteligência Artificial, Automação e Sistemas para Empresas\nContato: contato@flowgenius.com.br · Curitiba, PR',
      },
      messages: {
        whatsappSend:
          'Olá, Mariana! Tudo bem? Conforme conversamos, envio a proposta comercial da Flow Genius para a Automação de Atendimento Comercial e Triagem com IA. O escopo completo, prazo de 25 dias úteis e investimento de R$ 14.800,00 estão detalhados no documento (validade de 15 dias corridos). Fico à disposição para analisarmos juntos os próximos passos.',
        politeFollowUp:
          'Olá, Mariana! Passando para saber se você e a equipe da Alencar Logística conseguiram revisar a proposta de Automação de Atendimento com IA. Caso haja alguma dúvida sobre as etapas de integração com o CRM ou sobre o cronograma, posso esclarecer em uma conversa rápida.',
        negotiationResume:
          'Olá, Mariana, tudo bem? Como a validade da proposta de Automação de Atendimento Comercial está se aproximando do prazo de 15 dias corridos, gostaria de verificar se ainda faz sentido avançarmos com o projeto neste ciclo ou se precisamos ajustar o momento de início do kickoff.',
      },
    },
  },
  {
    id: 'agencia-performance',
    label: 'Agência & Tráfego',
    proposal: {
      id: 'demo-agencia-02',
      ownerId: 'demo',
      status: 'gerada',
      aiGenerated: true,
      aiModel: 'gemini-4-hydrogen',
      createdAt: new Date('2026-11-22T14:00:00Z'),
      updatedAt: new Date('2026-11-22T14:00:00Z'),
      input: {
        providerCompany: 'Norte Digital Assessoria',
        providerContact: 'comercial@nortedigital.com.br · Belo Horizonte, MG',
        clientName: 'Rafael Mendes',
        clientCompany: 'Clínica OdontoPrime',
        serviceName: 'Gestão Mensal de Mídia Paga e Páginas de Captação',
        serviceDescription:
          'Estruturação de campanhas em Google Ads e Meta Ads com rastreamento de conversões, revisão de páginas de destino e acompanhamento semanal de métricas de aquisição.',
        deliverables: [
          'Auditoria de contas de anúncios e configuração de tagueamento',
          'Estruturação de campanhas em Google Ads e Meta Ads',
          'Criação e publicação de 1 página de captação dedicada',
          'Relatório quinzenal de desempenho e reunião mensal de alinhamento',
        ],
        objective:
          'Estruturar a captação recorrente de agendamentos qualificados com clareza de verba e previsibilidade operacional.',
        priceBRL: 3200,
        deadline: '10 dias úteis para entrada no ar + gestão mensal',
        paymentTerms: 'Mensalidade recorrente com vencimento todo dia 10 via boleto ou Pix',
        validity: '10 dias corridos',
        notes: 'Verba de investimento em mídia é paga diretamente pelo cliente às plataformas.',
        tone: 'objetivo',
      },
      sections: {
        coverSubtitle: 'Estruturação de aquisição digital com rastreamento e acompanhamento contínuo',
        companyPresentation:
          'A Norte Digital Assessoria atua no planejamento, execução e mensuração de campanhas de mídia paga e páginas de conversão para empresas de serviços locais e regionais.',
        contextAndObjective:
          'Esta proposta atende à solicitação de Rafael Mendes (Clínica OdontoPrime) para estruturar a captação recorrente de agendamentos com clareza de verba e acompanhamento periódico.',
        solutionDescription:
          'O trabalho envolve configuração completa de rastreamento de eventos, segmentação regional em Google Ads e Meta Ads, publicação de página dedicada e ciclos contínuos de ajuste com base em dados reais das contas.',
        scopeNarrative:
          'O escopo abaixo reúne integralmente os entregáveis previstos nesta contratação:',
        investmentNotes:
          'Valor mensal de honorários de gestão estabelecido em R$ 3.200,00, conforme condições comerciais abaixo.',
        timelineNotes:
          'Prazo de implantação inicial de 10 dias úteis para entrada no ar após recebimento dos acessos, seguido de gestão mensal.',
        commercialConditions:
          'Pagamento: mensalidade recorrente com vencimento todo dia 10 via boleto ou Pix. Validade da proposta: 10 dias corridos. Verba de mídia paga diretamente pelo cliente às plataformas.',
        nextSteps:
          'Após o aceite desta proposta, enviaremos o checklist de acessos às contas de anúncios e agendaremos a reunião de kickoff.',
        companyContacts:
          'Norte Digital Assessoria\ncomercial@nortedigital.com.br · Belo Horizonte, MG',
      },
      messages: {
        whatsappSend:
          'Olá, Rafael! Segue a proposta da Norte Digital Assessoria para Gestão Mensal de Mídia Paga e Páginas de Captação da Clínica OdontoPrime (R$ 3.200,00/mês, implantação em 10 dias úteis, validade de 10 dias corridos). Fico à disposição para revisarmos os entregáveis.',
        politeFollowUp:
          'Olá, Rafael, tudo bem? Passando para confirmar se conseguiu avaliar a proposta de mídia paga para a Clínica OdontoPrime e se ficou alguma dúvida sobre o cronograma de 10 dias úteis.',
        negotiationResume:
          'Olá, Rafael! A validade de 10 dias corridos da nossa proposta está se encerrando. Caso queira iniciar a implantação ainda neste mês, posso reservar a agenda de kickoff para esta semana.',
      },
    },
  },
  {
    id: 'consultoria-b2b',
    label: 'Consultoria B2B',
    proposal: {
      id: 'demo-consultoria-03',
      ownerId: 'demo',
      status: 'gerada',
      aiGenerated: true,
      aiModel: 'gemini-4-hydrogen',
      createdAt: new Date('2026-11-24T09:00:00Z'),
      updatedAt: new Date('2026-11-24T09:00:00Z'),
      input: {
        providerCompany: 'Vértice Gestão Empresarial',
        providerContact: 'projetos@verticegestao.com.br · São Paulo, SP',
        clientName: 'Eduardo Vasconcelos',
        clientCompany: 'Metalúrgica Paulista Ltda.',
        serviceName: 'Reestruturação Financeira e Fluxo de Caixa Gerencial',
        serviceDescription:
          'Diagnóstico completo do plano de contas, implantação de rotina de conciliação e DRE gerencial mensal para apoiar decisões de diretoria.',
        deliverables: [
          'Diagnóstico financeiro dos últimos 6 meses e plano de contas',
          'Estruturação de fluxo de caixa diário e projeção de 90 dias',
          'Modelo de DRE gerencial e painel de indicadores financeiros',
          'Capacitação da equipe administrativa em 4 sessões acompanhadas',
        ],
        objective:
          'Dar visibilidade diária de entradas, saídas, margens por linha e necessidade de capital de giro.',
        priceBRL: 9500,
        deadline: '30 dias corridos',
        paymentTerms: 'Entrada de 40% na assinatura e 60% após entrega do painel e DRE',
        validity: '20 dias corridos',
        notes: 'Reuniões semanais remotas com a equipe financeira do cliente.',
        tone: 'profissional',
      },
      sections: {
        coverSubtitle: 'Implantação de controles gerenciais, DRE e previsibilidade de caixa',
        companyPresentation:
          'A Vértice Gestão Empresarial presta consultoria financeira e operacional para indústrias e prestadores de serviços de pequeno e médio porte.',
        contextAndObjective:
          'Elaborada para Eduardo Vasconcelos (Metalúrgica Paulista Ltda.), esta proposta visa dar visibilidade diária de entradas, saídas, margens por linha e necessidade de capital de giro.',
        solutionDescription:
          'O projeto combina revisão do plano de contas, organização da rotina de conciliação e implantação de relatórios gerenciais claros para uso contínuo pela equipe administrativa.',
        scopeNarrative:
          'As entregas previstas ao longo do projeto estão listadas de forma objetiva abaixo:',
        investmentNotes:
          'O investimento total para execução integral do projeto é de R$ 9.500,00.',
        timelineNotes:
          'Prazo total de execução definido em 30 dias corridos a partir da entrega dos extratos e acessos iniciais.',
        commercialConditions:
          'Condições comerciais: entrada de 40% na assinatura e 60% após entrega do painel e DRE. Validade de 20 dias corridos. Reuniões semanais remotas com a equipe financeira do cliente.',
        nextSteps:
          'Confirmada a aprovação, encaminharemos o contrato de prestação de serviços e a relação inicial de documentos para o diagnóstico.',
        companyContacts:
          'Vértice Gestão Empresarial\nprojetos@verticegestao.com.br · São Paulo, SP',
      },
      messages: {
        whatsappSend:
          'Prezado Eduardo, tudo bem? Encaminho a proposta da Vértice Gestão Empresarial para Reestruturação Financeira e Fluxo de Caixa da Metalúrgica Paulista (R$ 9.500,00, prazo de 30 dias corridos, validade de 20 dias corridos). Estou à disposição para alinhamento.',
        politeFollowUp:
          'Olá, Eduardo! Gostaria de verificar se você teve oportunidade de revisar os entregáveis e o cronograma de 30 dias da nossa proposta financeira.',
        negotiationResume:
          'Olá, Eduardo! Como a validade de 20 dias corridos desta proposta está próxima do vencimento, fico à disposição para confirmar o cronograma ou esclarecer qualquer ponto com a diretoria.',
      },
    },
  },
];

export const DEMO_PROPOSAL: Proposal = DEMO_SCENARIOS[0].proposal;
