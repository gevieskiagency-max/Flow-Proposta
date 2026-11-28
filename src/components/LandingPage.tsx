import React, { useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import {
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Edit3,
  FileText,
  FolderOpen,
  Layers,
  Menu,
  MessageSquare,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DEFAULT_MONTHLY_GENERATION_LIMIT,
  DEMO_SCENARIOS,
  formatCurrencyBRL,
  getValidatedHttpsUrl,
  OFFICIAL_CAKTO_CHECKOUT_URL,
  SUBSCRIPTION_PRICE_BRL,
  TONE_LABELS,
  type AppHealth,
  type Proposal,
  type ProposalMessages,
  type ProposalTone,
} from '../types/proposal';
import { ProposalDocument } from './ProposalDocument';

interface LandingPageProps {
  isAuthenticated: boolean;
  health: AppHealth | null;
  onLoginCTA: () => void;
  onCreateProposalCTA: () => void;
}

const REVEAL_TRANSITION = { duration: 0.45, ease: [0.16, 1, 0.3, 1] as const };

const FAQ_ITEMS = [
  {
    q: 'Como funciona o Flow Propostas?',
    a: 'Você preenche um formulário estruturado com os dados da sua empresa, cliente, serviço, entregáveis, investimento, prazo e condições. O servidor aciona a inteligência artificial para organizar a redação comercial preservando seus dados fixos, e você pode editar tudo, exportar em PDF A4 e copiar três mensagens prontas para WhatsApp.',
  },
  {
    q: 'Preciso saber utilizar inteligência artificial?',
    a: 'Não. Você não precisa escrever prompts nem configurar modelos. Basta preencher os campos comerciais do serviço e escolher o tom de comunicação (Profissional, Consultivo ou Objetivo).',
  },
  {
    q: 'Posso editar as propostas?',
    a: 'Sim. Antes de exportar em PDF ou enviar ao cliente, você pode editar livremente tanto os valores, prazos, entregáveis e condições quanto todos os textos redigidos em cada seção da proposta, salvando tudo no seu histórico.',
  },
  {
    q: 'Como funciona a assinatura mensal?',
    a: 'O Flow Propostas é um software por assinatura única de R$ 97,00 por mês, com cobrança recorrente processada pela Cakto. Enquanto sua assinatura estiver ativa, você utiliza o painel online normalmente.',
  },
  {
    q: 'Existe limite de gerações?',
    a: 'Sim. Para manter a previsibilidade operacional do uso de IA, a assinatura inclui até 50 gerações com inteligência artificial por ciclo mensal pago (configuração inicial da plataforma). A franquia é renovada uma vez a cada ciclo confirmado, sem acúmulo de gerações não utilizadas de um mês para o outro.',
  },
  {
    q: 'Posso cancelar?',
    a: 'Sim. O cancelamento pode ser solicitado a qualquer momento antes da próxima cobrança diretamente na Cakto ou com o suporte da Flow Genius. Novas renovações são interrompidas e o acesso permanece disponível até o término do ciclo já pago.',
  },
  {
    q: 'Como recebo meu acesso após o pagamento?',
    a: 'Após a confirmação do pagamento na Cakto utilizando o mesmo e-mail da sua conta no Flow Propostas, a assinatura é liberada no painel do assinante. Você também pode verificar o estado da sua assinatura em tempo real na aba Assinatura após fazer login.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  isAuthenticated,
  health,
  onLoginCTA,
  onCreateProposalCTA,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroView, setHeroView] = useState<'combined' | 'a4'>('combined');
  const [scenarioIndex, setScenarioIndex] = useState(0);
  const [customClientName, setCustomClientName] = useState('');
  const [customPriceInput, setCustomPriceInput] = useState('');
  const [customTone, setCustomTone] = useState<ProposalTone | null>(null);

  const [demoTab, setDemoTab] = useState<'document' | 'messages'>('document');
  const [copiedKey, setCopiedKey] = useState<keyof ProposalMessages | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [checkoutNoticeOpen, setCheckoutNoticeOpen] = useState(false);
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | 'contact' | null>(null);

  const checkoutUrl = health
    ? getValidatedHttpsUrl(health.checkoutCaktoUrl)
    : getValidatedHttpsUrl(OFFICIAL_CAKTO_CHECKOUT_URL);
  const monthlyLimit = health?.monthlyGenerationLimit || DEFAULT_MONTHLY_GENERATION_LIMIT;

  const baseScenario = DEMO_SCENARIOS[scenarioIndex]?.proposal || DEMO_SCENARIOS[0].proposal;
  const parsedDemoPrice = Number(customPriceInput.replace(/[^\d.,]/g, '').replace(',', '.'));
  const activePrice =
    customPriceInput.trim() !== '' && Number.isFinite(parsedDemoPrice) && parsedDemoPrice >= 0
      ? parsedDemoPrice
      : baseScenario.input.priceBRL;
  const activeClient = customClientName.trim() || baseScenario.input.clientName;
  const activeTone = customTone || baseScenario.input.tone;

  const previewProposal: Proposal = {
    ...baseScenario,
    input: {
      ...baseScenario.input,
      clientName: activeClient,
      priceBRL: activePrice,
      tone: activeTone,
    },
    messages: {
      ...baseScenario.messages,
      whatsappSend: baseScenario.messages.whatsappSend
        .replace(baseScenario.input.clientName, activeClient)
        .replace(formatCurrencyBRL(baseScenario.input.priceBRL), formatCurrencyBRL(activePrice)),
      politeFollowUp: baseScenario.messages.politeFollowUp.replace(
        baseScenario.input.clientName,
        activeClient
      ),
      negotiationResume: baseScenario.messages.negotiationResume.replace(
        baseScenario.input.clientName,
        activeClient
      ),
    },
  };

  const handleCopyDemoMessage = async (key: keyof ProposalMessages, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  };

  const renderCheckoutCTA = (label: string, className: string, showArrow = true) => {
    if (checkoutUrl) {
      return (
        <a
          href={checkoutUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setMobileMenuOpen(false)}
          className={className}
        >
          <span>{label}</span>
          {showArrow && <ArrowRight className="w-4 h-4 shrink-0" />}
        </a>
      );
    }
    return (
      <button
        type="button"
        onClick={() => {
          setMobileMenuOpen(false);
          setCheckoutNoticeOpen(true);
        }}
        className={className}
      >
        <span>{label}</span>
        {showArrow && <ArrowRight className="w-4 h-4 shrink-0" />}
      </button>
    );
  };

  const heroBriefing = DEMO_SCENARIOS[0].proposal;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#080808] text-[#F5F5F5] overflow-x-clip selection:bg-[#FF6200] selection:text-[#080808]">
        {/* 1. HEADER PREMIUM */}
        <header className="sticky top-0 z-40 bg-[#080808]/85 backdrop-blur-md border-b border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 lg:gap-8">
            {/* Logo Flow Propostas by Flow Genius */}
            <a
              href="#inicio"
              className="flex items-center gap-3 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6200] rounded-lg"
            >
              <span
                aria-hidden="true"
                className="w-8 h-8 rounded-lg bg-[#FF6200] flex items-center justify-center shrink-0"
              >
                <span className="w-3.5 h-3.5 border-2 border-[#080808] rounded-xs rotate-12 block" />
              </span>
              <span className="leading-tight">
                <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#F5F5F5] block whitespace-nowrap">
                  Flow Propostas
                </span>
                <span className="text-[11px] text-[#A9ABB3] block whitespace-nowrap">
                  by Flow Genius
                </span>
              </span>
            </a>

            {/* Menu Desktop */}
            <nav
              aria-label="Navegação principal"
              className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#A9ABB3]"
            >
              <a
                href="#solucao"
                className="hover:text-[#F5F5F5] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF8A30]"
              >
                Como Funciona
              </a>
              <a
                href="#funcionalidades"
                className="hover:text-[#F5F5F5] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF8A30]"
              >
                Funcionalidades
              </a>
              <a
                href="#demonstracao"
                className="hover:text-[#F5F5F5] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF8A30]"
              >
                Demonstração
              </a>
              <a
                href="#precos"
                className="hover:text-[#F5F5F5] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF8A30]"
              >
                Preços
              </a>
              <a
                href="#faq"
                className="hover:text-[#F5F5F5] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF8A30]"
              >
                Dúvidas
              </a>
            </nav>

            {/* Ações Desktop + Mobile */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onLoginCTA}
                className="hidden sm:inline-flex items-center px-3.5 py-2 text-sm font-medium text-[#F5F5F5] hover:text-[#FF8A30] border border-white/15 hover:border-[#FF6200]/50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6200]"
              >
                {isAuthenticated ? 'Acessar painel' : 'Entrar'}
              </button>

              {renderCheckoutCTA(
                'Começar agora',
                'hidden sm:inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A30]',
                false
              )}

              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
                aria-expanded={mobileMenuOpen}
                className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-white/15 bg-[#171719] text-[#F5F5F5] hover:border-[#FF6200]/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6200]"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Menu Mobile */}
          {mobileMenuOpen && (
            <div className="lg:hidden bg-[#171719] border-t border-white/10 px-4 py-4 space-y-2">
              {[
                { href: '#solucao', label: 'Como Funciona' },
                { href: '#funcionalidades', label: 'Funcionalidades' },
                { href: '#demonstracao', label: 'Demonstração' },
                { href: '#precos', label: 'Preços' },
                { href: '#faq', label: 'Dúvidas' },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2.5 text-sm font-medium text-[#F5F5F5] hover:bg-white/5 rounded-lg"
                >
                  {link.label}
                </a>
              ))}
              <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onLoginCTA();
                  }}
                  className="w-full py-2.5 px-4 text-sm font-medium text-[#F5F5F5] border border-white/15 rounded-lg hover:bg-white/5"
                >
                  {isAuthenticated ? 'Acessar painel' : 'Entrar'}
                </button>
                {renderCheckoutCTA(
                  'Começar agora',
                  'w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg',
                  false
                )}
              </div>
            </div>
          )}
        </header>

        <main>
          {/* 2. HERO SECTION DE ALTO IMPACTO */}
          <section id="inicio" className="relative pt-12 pb-16 sm:pt-16 sm:pb-24 lg:pt-20 lg:pb-28">
            {/* Brilho laranja discreto e controlado */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[780px] h-[420px] rounded-full opacity-20 blur-[120px]"
              style={{
                background:
                  'radial-gradient(circle, rgba(255,98,0,0.45) 0%, rgba(255,98,0,0.08) 55%, transparent 75%)',
              }}
            />

            <div className="relative max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
              {/* Coluna Editorial Esquerda */}
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={REVEAL_TRANSITION}
                className="lg:col-span-6 space-y-6"
              >
                <div className="inline-flex items-center px-3 py-1.5 rounded-md border border-[#FF6200]/35 bg-[#FF6200]/10">
                  <span className="text-[11px] sm:text-xs font-semibold tracking-wider text-[#FF8A30] uppercase">
                    INTELIGÊNCIA ARTIFICIAL PARA QUEM VENDE SERVIÇOS
                  </span>
                </div>

                <h1
                  className="font-display font-bold tracking-tight text-[#F5F5F5] text-balance"
                  style={{ fontSize: 'clamp(2.1rem, 3.8vw, 3.35rem)', lineHeight: 1.08 }}
                >
                  Pare de enviar propostas que parecem apenas mais um orçamento.{' '}
                  <span className="text-[#FF6200]">
                    Apresente seu trabalho com mais profissionalismo.
                  </span>
                </h1>

                <p className="text-base sm:text-lg text-[#A9ABB3] leading-relaxed max-w-xl">
                  Transforme as informações do seu serviço em propostas comerciais profissionais, personalizadas e prontas para enviar — com inteligência artificial.
                </p>

                <div className="pt-1 flex flex-wrap items-center gap-3.5">
                  {renderCheckoutCTA(
                    'Criar minhas propostas — R$ 97/mês',
                    'inline-flex items-center justify-center gap-2.5 px-6 py-3.5 text-sm sm:text-base font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg transition-all shadow-[0_0_32px_rgba(255,98,0,0.22)] hover:shadow-[0_0_40px_rgba(255,138,48,0.32)] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A30]'
                  )}

                  <a
                    href="#demonstracao"
                    className="inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm sm:text-base font-medium text-[#F5F5F5] bg-[#171719] border border-white/15 hover:border-[#FF6200]/50 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6200]"
                  >
                    Ver demonstração
                  </a>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm text-[#A9ABB3]">
                  <span>Assinatura mensal recorrente pela Cakto</span>
                  <span aria-hidden="true" className="text-white/20">
                    ·
                  </span>
                  <span>Cancele quando quiser</span>
                  <span aria-hidden="true" className="text-white/20">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={onLoginCTA}
                    className="font-medium text-[#FF8A30] hover:text-[#F5F5F5] transition-colors underline underline-offset-4"
                  >
                    {isAuthenticated ? 'Abrir meu painel' : 'Já sou assinante'}
                  </button>
                </div>
              </motion.div>

              {/* Coluna Direita: Mockup Realista Briefing -> Documento A4 */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...REVEAL_TRANSITION, delay: 0.08 }}
                className="lg:col-span-6"
              >
                <div className="bg-[#171719] border border-white/10 rounded-2xl p-4 sm:p-5 shadow-2xl">
                  {/* Barra Superior do Mockup */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 mb-4 border-b border-white/10">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Sparkles className="w-4 h-4 text-[#FF6200] shrink-0" />
                      <span className="text-xs font-medium text-[#F5F5F5] truncate">
                        Flow Propostas · Prévia do Fluxo Real
                      </span>
                    </div>

                    <div className="flex items-center gap-1 p-1 bg-[#080808] border border-white/10 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setHeroView('combined')}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                          heroView === 'combined'
                            ? 'bg-[#FF6200] text-[#080808]'
                            : 'text-[#A9ABB3] hover:text-[#F5F5F5]'
                        }`}
                      >
                        Transformação
                      </button>
                      <button
                        type="button"
                        onClick={() => setHeroView('a4')}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                          heroView === 'a4'
                            ? 'bg-[#FF6200] text-[#080808]'
                            : 'text-[#A9ABB3] hover:text-[#F5F5F5]'
                        }`}
                      >
                        Folha A4
                      </button>
                    </div>
                  </div>

                  {/* Grade Interna do Mockup */}
                  <div
                    className={`grid gap-4 items-stretch ${
                      heroView === 'combined' ? 'grid-cols-1 sm:grid-cols-12' : 'grid-cols-1'
                    }`}
                  >
                    {heroView === 'combined' && (
                      <div className="sm:col-span-5 bg-[#080808] border border-white/10 rounded-xl p-4 flex flex-col justify-between space-y-4">
                        <div className="space-y-3">
                          <div className="flex items-center justify-between text-[11px] text-[#A9ABB3]">
                            <span className="font-semibold text-[#F5F5F5]">
                              1. Dados do Serviço
                            </span>
                            <span className="text-[#FF8A30]">Exemplo fictício</span>
                          </div>

                          <div className="space-y-2.5 text-xs">
                            <div className="p-2.5 rounded-lg bg-[#171719] border border-white/10">
                              <span className="text-[10px] text-[#A9ABB3] block">Cliente</span>
                              <span className="text-[#F5F5F5] font-medium">
                                {heroBriefing.input.clientName} · Alencar Logística
                              </span>
                            </div>

                            <div className="p-2.5 rounded-lg bg-[#171719] border border-white/10">
                              <span className="text-[10px] text-[#A9ABB3] block">Serviço</span>
                              <span className="text-[#F5F5F5] font-medium line-clamp-2">
                                {heroBriefing.input.serviceName}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div className="p-2.5 rounded-lg bg-[#171719] border border-white/10">
                                <span className="text-[10px] text-[#A9ABB3] block">Valor fixo</span>
                                <span className="text-[#F5F5F5] font-semibold tabular-nums">
                                  R$ 14.800,00
                                </span>
                              </div>
                              <div className="p-2.5 rounded-lg bg-[#171719] border border-white/10">
                                <span className="text-[10px] text-[#A9ABB3] block">Prazo</span>
                                <span className="text-[#F5F5F5] font-medium">25 dias úteis</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-white/10 flex items-center justify-between text-[11px]">
                          <span className="text-[#A9ABB3]">Tom: Consultivo</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#FF8A30]">
                            Organizado com IA
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Prévia Realista de Documento A4 (Fundo branco interno intencional) */}
                    <div
                      className={`${
                        heroView === 'combined' ? 'sm:col-span-7' : ''
                      } bg-white text-[#171719] rounded-xl overflow-hidden border border-white/20 flex flex-col justify-between`}
                    >
                      <div>
                        {/* Capa A4 */}
                        <div className="bg-[#080808] text-[#F5F5F5] px-4 py-3.5 border-b-2 border-[#FF6200]">
                          <div className="flex items-center justify-between text-[10px] text-[#A9ABB3]">
                            <span className="uppercase tracking-wider text-[#FF8A30] font-semibold">
                              Proposta Comercial
                            </span>
                            <span>Validade: 15 dias</span>
                          </div>
                          <p className="font-display text-sm font-bold text-[#F5F5F5] mt-1 leading-snug">
                            {heroBriefing.input.serviceName}
                          </p>
                          <p className="text-[11px] text-[#A9ABB3] mt-1">
                            Preparado para {heroBriefing.input.clientName}
                          </p>
                        </div>

                        {/* Miolo A4 */}
                        <div className="p-4 space-y-3 text-[11px] leading-relaxed">
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#FF6200]">
                              01. Contexto e Solução
                            </p>
                            <p className="text-slate-700 mt-1 line-clamp-3">
                              {heroBriefing.sections.solutionDescription}
                            </p>
                          </div>

                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                              02. Entregáveis Confirmados
                            </p>
                            <ul className="space-y-1">
                              {heroBriefing.input.deliverables.slice(0, 3).map((d) => (
                                <li key={d} className="flex items-start gap-1.5 text-slate-800">
                                  <Check className="w-3 h-3 text-[#FF6200] shrink-0 mt-0.5" />
                                  <span className="line-clamp-1">{d}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                            <div className="bg-slate-50 rounded p-2 border border-slate-200">
                              <span className="text-[9px] text-slate-500 block">Investimento</span>
                              <span className="font-display text-xs font-bold text-slate-900 tabular-nums">
                                R$ 14.800,00
                              </span>
                            </div>
                            <div className="bg-slate-50 rounded p-2 border border-slate-200">
                              <span className="text-[9px] text-slate-500 block">Pagamento</span>
                              <span className="text-[10px] font-semibold text-slate-800 line-clamp-1">
                                50% aprovação / 50% entrega
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="px-4 py-2.5 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-600">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Printer className="w-3 h-3 text-[#FF6200]" />
                          Formato A4 pronto para PDF
                        </span>
                        <span className="font-semibold text-slate-800">+ 3 roteiros WhatsApp</span>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          </section>

          {/* 3. SEÇÃO DO PROBLEMA */}
          <section className="border-t border-white/10 bg-[#080808] py-16 sm:py-24">
            <div className="max-w-7xl mx-auto px-4 sm:px-6">
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={REVEAL_TRANSITION}
                className="max-w-3xl mb-12"
              >
                <p className="text-xs font-semibold tracking-wider text-[#FF8A30] uppercase mb-3">
                  O Gargalo Comercial
                </p>
                <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#F5F5F5] text-balance">
                  Seu serviço pode ser excelente. Sua apresentação precisa acompanhar.
                </h2>
              </motion.div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {[
                  {
                    icon: Clock,
                    title: 'Tempo gasto preparando propostas',
                    desc: 'Reescrever textos, ajustar escopos antigos e formatar documentos do zero consome horas produtivas que poderiam ir para entregas ou novos clientes.',
                  },
                  {
                    icon: Layers,
                    title: 'Documentos sem padronização',
                    desc: 'Cada orçamento sai com um layout, linguagem ou estrutura diferente, reduzindo a clareza sobre o que está incluído no projeto.',
                  },
                  {
                    icon: MessageSquare,
                    title: 'Dificuldade de organizar a comunicação comercial',
                    desc: 'Depois de enviar o PDF, falta agilidade para redigir mensagens educadas de envio, acompanhamento e retomada de negociação.',
                  },
                ].map((item, index) => {
                  const Icon = item.icon;
                  return (
                    <motion.div
                      key={item.title}
                      initial={{ opacity: 0, y: 14 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.2 }}
                      transition={{ ...REVEAL_TRANSITION, delay: index * 0.06 }}
                      className="bg-[#171719] border border-white/10 hover:border-[#FF6200]/40 rounded-xl p-6 sm:p-7 transition-colors"
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#080808] border border-white/10 flex items-center justify-center mb-5">
                        <Icon className="w-5 h-5 text-[#FF6200]" />
                      </div>
                      <h3 className="font-display text-lg font-semibold text-[#F5F5F5]">
                        {item.title}
                      </h3>
                      <p className="text-sm text-[#A9ABB3] mt-2.5 leading-relaxed">{item.desc}</p>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 4. SEÇÃO DA SOLUÇÃO */}
          <section id="solucao" className="border-t border-white/10 bg-[#171719]/40 py-16 sm:py-24">
            <div className="max-w-7xl mx-auto px-4 sm:px-6">
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={REVEAL_TRANSITION}
                className="max-w-3xl mb-14"
              >
                <p className="text-xs font-semibold tracking-wider text-[#FF8A30] uppercase mb-3">
                  Como Funciona
                </p>
                <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#F5F5F5] text-balance">
                  Da ideia à proposta profissional, em poucos passos.
                </h2>
              </motion.div>

              <div className="relative grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
                {/* Linha conectora em desktop */}
                <div
                  aria-hidden="true"
                  className="hidden md:block absolute top-11 left-[16%] right-[16%] h-px bg-gradient-to-r from-[#FF6200]/50 via-white/15 to-[#FF6200]/50"
                />

                {[
                  {
                    step: '01.',
                    title: 'Informe os dados do seu serviço',
                    desc: 'Preencha empresa prestadora, cliente, serviço, objetivo, entregáveis, investimento em reais, prazo, condições comerciais e validade.',
                    detail: 'Seus valores e prazos ficam protegidos em campos estruturados.',
                  },
                  {
                    step: '02.',
                    title: 'A inteligência artificial organiza a apresentação',
                    desc: 'No servidor, a IA redige a apresentação institucional, contextualização, descrição da solução, próximos passos e três mensagens para WhatsApp.',
                    detail: 'Sem inventar preços, prazos ou garantias não informadas.',
                  },
                  {
                    step: '03.',
                    title: 'Personalize, salve e exporte sua proposta',
                    desc: 'Revise qualquer seção no editor completo, acompanhe o status no histórico da conta e exporte o documento diagramado em PDF A4.',
                    detail: 'Copie as mensagens comerciais com um clique.',
                  },
                ].map((item, idx) => (
                  <motion.div
                    key={item.step}
                    initial={{ opacity: 0, y: 14 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ ...REVEAL_TRANSITION, delay: idx * 0.08 }}
                    className="relative bg-[#171719] border border-white/10 rounded-xl p-6 sm:p-7 flex flex-col justify-between"
                  >
                    <div>
                      <div className="w-10 h-10 rounded-lg bg-[#080808] border border-[#FF6200]/40 flex items-center justify-center mb-5 relative z-10">
                        <span className="font-display text-sm font-bold text-[#FF6200] tabular-nums">
                          {item.step}
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-semibold text-[#F5F5F5]">
                        {item.title}
                      </h3>
                      <p className="text-sm text-[#A9ABB3] mt-2.5 leading-relaxed">{item.desc}</p>
                    </div>

                    <p className="text-xs text-[#FF8A30] font-medium mt-5 pt-4 border-t border-white/10">
                      {item.detail}
                    </p>
                  </motion.div>
                ))}
              </div>
            </div>
          </section>

          {/* 5. SHOWCASE DO PRODUTO */}
          <section id="funcionalidades" className="border-t border-white/10 bg-[#080808] py-16 sm:py-24">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={REVEAL_TRANSITION}
                className="flex flex-wrap items-end justify-between gap-4"
              >
                <div className="max-w-3xl">
                  <p className="text-xs font-semibold tracking-wider text-[#FF8A30] uppercase mb-3">
                    Ecossistema da Ferramenta
                  </p>
                  <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#F5F5F5] text-balance">
                    Uma ferramenta feita para fazer parte da sua rotina comercial.
                  </h2>
                </div>
                <span className="text-xs text-[#A9ABB3]">
                  Demonstração ilustrativa da interface do sistema
                </span>
              </motion.div>

              {/* Composição Visual do Produto (Dashboard + Editor + PDF) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                {/* Painel & Histórico ilustrativo */}
                <div className="lg:col-span-7 bg-[#171719] border border-white/10 rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
                    <div>
                      <span className="text-xs text-[#A9ABB3] block">Painel do Assinante</span>
                      <span className="font-display text-base font-bold text-[#F5F5F5]">
                        Gestão de Propostas e Franquia Mensal
                      </span>
                    </div>
                    <span className="px-3 py-1 text-xs font-medium rounded-md bg-[#FF6200]/15 text-[#FF8A30] border border-[#FF6200]/30">
                      Ciclo ativo · {monthlyLimit} gerações/mês
                    </span>
                  </div>

                  {/* KPIs ilustrativos do app */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="bg-[#080808] border border-white/10 rounded-xl p-4">
                      <span className="text-xs text-[#A9ABB3]">Status da Assinatura</span>
                      <p className="font-display text-base font-bold text-[#F5F5F5] mt-1">
                        Ativa (Cakto)
                      </p>
                    </div>
                    <div className="bg-[#080808] border border-white/10 rounded-xl p-4">
                      <span className="text-xs text-[#A9ABB3]">Franquia do Ciclo</span>
                      <p className="font-display text-base font-bold text-[#FF8A30] mt-1 tabular-nums">
                        Até {monthlyLimit} gerações
                      </p>
                    </div>
                    <div className="col-span-2 sm:col-span-1 bg-[#080808] border border-white/10 rounded-xl p-4">
                      <span className="text-xs text-[#A9ABB3]">Perfil da Empresa</span>
                      <p className="font-display text-base font-bold text-[#F5F5F5] mt-1">
                        Preenchimento auto
                      </p>
                    </div>
                  </div>

                  {/* Lista ilustrativa do histórico */}
                  <div className="bg-[#080808] border border-white/10 rounded-xl divide-y divide-white/10">
                    {DEMO_SCENARIOS.map((sc) => (
                      <div
                        key={sc.id}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#F5F5F5] truncate">
                            {sc.proposal.input.serviceName}
                          </p>
                          <p className="text-[#A9ABB3] mt-0.5">
                            {sc.proposal.input.clientName} · {sc.proposal.input.clientCompany}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-semibold text-[#F5F5F5] tabular-nums">
                            {formatCurrencyBRL(sc.proposal.input.priceBRL)}
                          </span>
                          <span className="text-[#FF8A30] font-medium">Editar · PDF</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Coluna Direita: Editor + WhatsApp + Exportação */}
                <div className="lg:col-span-5 bg-[#171719] border border-white/10 rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <span className="font-display text-sm font-semibold text-[#F5F5F5]">
                        Editor + Exportação A4 + WhatsApp
                      </span>
                      <span className="text-[11px] text-[#A9ABB3]">Ilustração</span>
                    </div>

                    <div className="bg-[#080808] border border-white/10 rounded-xl p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#A9ABB3]">Seção editável</span>
                        <span className="text-[#FF8A30] font-medium">Salva no histórico</span>
                      </div>
                      <p className="text-xs text-[#F5F5F5] leading-relaxed">
                        &ldquo;A solução contempla a implantação do fluxo integrado ao WhatsApp Business e ao CRM, mantendo rigorosamente os entregáveis, o prazo de 25 dias úteis e o investimento acordado.&rdquo;
                      </p>
                    </div>

                    <div className="bg-[#080808] border border-white/10 rounded-xl p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#F5F5F5] font-medium">
                          Mensagens Comerciais (Copiar)
                        </span>
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-[#FF6200] text-[#080808] rounded">
                          Copiar texto
                        </span>
                      </div>
                      <p className="text-xs text-[#A9ABB3] leading-relaxed">
                        3 variações independentes prontas para você colar no WhatsApp: envio inicial da proposta, acompanhamento educado e retomada próxima ao vencimento.
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-[#A9ABB3]">
                    <span>Sem disparo automático de mensagens</span>
                    <span className="text-[#F5F5F5] font-medium">Controle total do usuário</span>
                  </div>
                </div>
              </div>

              {/* Grade das 6 Funcionalidades Principais */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {[
                  {
                    icon: Sparkles,
                    title: 'Propostas com IA',
                    desc: 'Redação estruturada em 10 seções no servidor preservando fielmente valores, prazos e condições.',
                  },
                  {
                    icon: Edit3,
                    title: 'Edição personalizada',
                    desc: 'Altere qualquer texto ou parâmetro comercial antes de aprovar, salvar ou imprimir.',
                  },
                  {
                    icon: Printer,
                    title: 'Exportação em PDF',
                    desc: 'Diagramação dedicada para impressão e exportação limpa em formato A4.',
                  },
                  {
                    icon: FolderOpen,
                    title: 'Histórico organizado',
                    desc: 'Busque por cliente, atualize status, duplique propostas antigas ou exclua com segurança.',
                  },
                  {
                    icon: MessageSquare,
                    title: 'Mensagens comerciais',
                    desc: 'Três roteiros independentes (envio, acompanhamento e retomada) com botão de copiar.',
                  },
                  {
                    icon: Building2,
                    title: 'Perfil da empresa',
                    desc: 'Cadastre dados institucionais, assinatura e condições padrão para preencher novas propostas.',
                  },
                ].map((feat) => {
                  const Icon = feat.icon;
                  return (
                    <div
                      key={feat.title}
                      className="bg-[#171719] border border-white/10 hover:border-[#FF6200]/40 rounded-xl p-5 flex items-start gap-4 transition-colors"
                    >
                      <div className="w-9 h-9 rounded-lg bg-[#080808] border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4 text-[#FF6200]" />
                      </div>
                      <div>
                        <h3 className="font-display text-base font-semibold text-[#F5F5F5]">
                          {feat.title}
                        </h3>
                        <p className="text-sm text-[#A9ABB3] mt-1 leading-relaxed">{feat.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 6. DEMONSTRAÇÃO INTERATIVA (100% Fictícia, Sem Cadastro) */}
          <section
            id="demonstracao"
            className="border-t border-white/10 bg-[#171719]/40 py-16 sm:py-24"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6">
              <div className="flex flex-wrap items-end justify-between gap-6 mb-8">
                <div className="max-w-2xl">
                  <p className="text-xs font-semibold tracking-wider text-[#FF8A30] uppercase mb-2">
                    Demonstração Interativa · Dados Fictícios
                  </p>
                  <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#F5F5F5] tracking-tight">
                    Veja na prática como uma proposta é estruturada
                  </h2>
                  <p className="text-sm sm:text-base text-[#A9ABB3] mt-2">
                    Explore modelos ilustrativos sem cadastro. Escolha um segmento fictício, ajuste a prévia abaixo e alterne entre o documento A4 e os roteiros de WhatsApp.
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#171719] border border-white/10 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setDemoTab('document')}
                    className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                      demoTab === 'document'
                        ? 'bg-[#FF6200] text-[#080808] font-semibold'
                        : 'text-[#A9ABB3] hover:text-[#F5F5F5]'
                    }`}
                  >
                    <FileText className="w-4 h-4" />
                    Proposta A4 (Exemplo)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoTab('messages')}
                    className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                      demoTab === 'messages'
                        ? 'bg-[#FF6200] text-[#080808] font-semibold'
                        : 'text-[#A9ABB3] hover:text-[#F5F5F5]'
                    }`}
                  >
                    <MessageSquare className="w-4 h-4" />
                    Mensagens WhatsApp (3)
                  </button>
                </div>
              </div>

              {/* Barra Interativa de Dados Fictícios */}
              <div className="bg-[#171719] border border-white/10 rounded-xl p-5 mb-8 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-[#A9ABB3] mb-2">
                    Cenário fictício ilustrativo
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {DEMO_SCENARIOS.map((sc, idx) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => {
                          setScenarioIndex(idx);
                          setCustomClientName('');
                          setCustomPriceInput('');
                          setCustomTone(null);
                        }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          scenarioIndex === idx
                            ? 'bg-[#FF6200] text-[#080808] border-[#FF6200] font-semibold'
                            : 'bg-[#080808] text-[#F5F5F5] border-white/15 hover:border-[#FF6200]/50'
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-[#A9ABB3] mb-1.5">
                    Nome do cliente na prévia
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={customClientName}
                    onChange={(e) => setCustomClientName(e.target.value)}
                    placeholder={baseScenario.input.clientName}
                    className="w-full px-3 py-2 text-sm text-[#F5F5F5] bg-[#080808] border border-white/15 rounded-lg placeholder:text-[#A9ABB3]/50 focus:outline-none focus:ring-2 focus:ring-[#FF6200]/40 focus:border-[#FF6200]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#A9ABB3] mb-1.5">
                    Valor na prévia (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    maxLength={16}
                    value={customPriceInput}
                    onChange={(e) => setCustomPriceInput(e.target.value)}
                    placeholder={String(baseScenario.input.priceBRL)}
                    className="w-full px-3 py-2 text-sm text-[#F5F5F5] bg-[#080808] border border-white/15 rounded-lg tabular-nums placeholder:text-[#A9ABB3]/50 focus:outline-none focus:ring-2 focus:ring-[#FF6200]/40 focus:border-[#FF6200]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#A9ABB3] mb-1.5">
                    Tom exibido
                  </label>
                  <select
                    value={activeTone}
                    onChange={(e) => setCustomTone(e.target.value as ProposalTone)}
                    className="w-full px-3 py-2 text-sm text-[#F5F5F5] bg-[#080808] border border-white/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6200]/40 focus:border-[#FF6200]"
                  >
                    {(Object.keys(TONE_LABELS) as ProposalTone[]).map((t) => (
                      <option key={t} value={t}>
                        {TONE_LABELS[t].title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {demoTab === 'document' ? (
                <div className="bg-[#171719] border border-white/10 rounded-2xl p-3 sm:p-6">
                  <ProposalDocument proposal={previewProposal} compact />
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {(
                    [
                      {
                        key: 'whatsappSend' as const,
                        title: '1. Envio pelo WhatsApp',
                        desc: 'Apresentação inicial para enviar junto ao PDF.',
                      },
                      {
                        key: 'politeFollowUp' as const,
                        title: '2. Acompanhamento',
                        desc: 'Contato educado após o envio para esclarecer dúvidas.',
                      },
                      {
                        key: 'negotiationResume' as const,
                        title: '3. Retomada',
                        desc: 'Reabertura respeitosa próxima à validade da proposta.',
                      },
                    ] as const
                  ).map((item) => (
                    <div
                      key={item.key}
                      className="bg-[#171719] border border-white/10 rounded-xl p-6 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3 mb-4">
                          <div>
                            <h3 className="font-display text-sm font-semibold text-[#F5F5F5]">
                              {item.title}
                            </h3>
                            <p className="text-xs text-[#A9ABB3] mt-0.5">{item.desc}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyDemoMessage(item.key, previewProposal.messages[item.key])
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg transition-colors shrink-0"
                          >
                            {copiedKey === item.key ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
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
                        <p className="text-sm text-[#F5F5F5]/90 leading-relaxed whitespace-pre-line">
                          {previewProposal.messages[item.key]}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* 7. SEÇÃO DE USO RECORRENTE */}
          <section className="border-t border-white/10 bg-[#080808] py-16 sm:py-24">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-5 space-y-4">
                <p className="text-xs font-semibold tracking-wider text-[#FF8A30] uppercase">
                  Uso Contínuo no Dia a Dia
                </p>
                <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#F5F5F5] text-balance">
                  Mais organização para cada nova oportunidade.
                </h2>
                <p className="text-sm sm:text-base text-[#A9ABB3] leading-relaxed">
                  Pensado para prestadores de serviços, agências, consultores e pequenas empresas que mantêm um fluxo frequente de orçamentos ao longo do mês.
                </p>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  {
                    icon: Sparkles,
                    title: 'Criar uma nova proposta',
                    desc: 'Inicie rapidamente com os dados da sua empresa já preenchidos pelo perfil salvo.',
                  },
                  {
                    icon: FolderOpen,
                    title: 'Consultar propostas anteriores',
                    desc: 'Filtre pelo status ou cliente e duplique estruturas que deram certo para novos negócios.',
                  },
                  {
                    icon: RefreshCw,
                    title: 'Ajustar condições',
                    desc: 'Atualize prazos, parcelamentos, validade e entregáveis no editor e salve uma nova versão.',
                  },
                  {
                    icon: MessageSquare,
                    title: 'Preparar mensagens de acompanhamento',
                    desc: 'Tenha sempre à mão os textos de envio, follow-up e retomada para copiar e colar no WhatsApp.',
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <div
                      key={card.title}
                      className="bg-[#171719] border border-white/10 rounded-xl p-5 space-y-2.5"
                    >
                      <Icon className="w-5 h-5 text-[#FF6200]" />
                      <h3 className="font-display text-base font-semibold text-[#F5F5F5]">
                        {card.title}
                      </h3>
                      <p className="text-sm text-[#A9ABB3] leading-relaxed">{card.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 8. PREÇOS (Plano Único R$ 97/mês) */}
          <section id="precos" className="border-t border-white/10 bg-[#171719]/40 py-16 sm:py-24">
            <div className="max-w-7xl mx-auto px-4 sm:px-6">
              <div className="max-w-2xl mx-auto text-center mb-12">
                <p className="text-xs font-semibold tracking-wider text-[#FF8A30] uppercase mb-2">
                  Assinatura Única
                </p>
                <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#F5F5F5] tracking-tight">
                  Um plano direto para toda a sua operação comercial
                </h2>
                <p className="text-sm sm:text-base text-[#A9ABB3] mt-3">
                  Sem planos confusos ou cobranças ocultas. Acesso completo ao sistema enquanto sua assinatura estiver ativa.
                </p>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={REVEAL_TRANSITION}
                className="max-w-xl mx-auto bg-[#171719] border border-[#FF6200]/45 rounded-2xl p-7 sm:p-10 shadow-[0_0_50px_rgba(255,98,0,0.08)]"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-4 pb-6 border-b border-white/10">
                  <div>
                    <h3 className="font-display text-xl font-bold tracking-tight text-[#F5F5F5]">
                      FLOW PROPOSTAS
                    </h3>
                    <p className="text-xs text-[#A9ABB3] mt-1">
                      Assinatura mensal recorrente pela Cakto
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="font-display text-3xl sm:text-4xl font-bold text-[#F5F5F5] tabular-nums">
                      R$ {SUBSCRIPTION_PRICE_BRL}
                      <span className="text-base font-medium text-[#A9ABB3]">/mês</span>
                    </p>
                  </div>
                </div>

                <ul className="py-6 space-y-3.5 text-sm sm:text-base text-[#F5F5F5]">
                  {[
                    'Criação de propostas com IA no servidor',
                    `Até ${monthlyLimit} gerações mensais por ciclo pago (renovadas sem acúmulo)`,
                    'Editor completo de dados comerciais e seções',
                    'Exportação limpa em PDF A4',
                    'Histórico organizado com duplicação e status',
                    'Mensagens comerciais prontas para WhatsApp',
                  ].map((benefit) => (
                    <li key={benefit} className="flex items-start gap-3">
                      <Check className="w-4 h-4 text-[#FF6200] shrink-0 mt-1" />
                      <span>{benefit}</span>
                    </li>
                  ))}
                </ul>

                <div className="space-y-4 pt-2">
                  {renderCheckoutCTA(
                    'Quero começar agora',
                    'w-full inline-flex items-center justify-center gap-2 px-6 py-4 text-base font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg transition-all shadow-[0_0_28px_rgba(255,98,0,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A30]'
                  )}

                  {!checkoutUrl && (
                    <p className="text-xs text-center font-medium text-[#FF8A30] bg-[#FF6200]/10 border border-[#FF6200]/30 rounded-lg py-2.5 px-3">
                      Checkout em configuração — URL oficial (<code className="font-mono">CHECKOUT_CAKTO_URL</code>) ainda não definida neste ambiente.
                    </p>
                  )}

                  <div className="p-4 bg-[#080808] border border-white/10 rounded-xl text-xs text-[#A9ABB3] leading-relaxed space-y-1.5">
                    <p>
                      <strong className="text-[#F5F5F5]">Pagamento recorrente mensal:</strong> cobrança automática de R$ 97,00 a cada ciclo pela Cakto enquanto a assinatura permanecer ativa.
                    </p>
                    <p>
                      <strong className="text-[#F5F5F5]">Cancelamento:</strong> cancele a qualquer momento antes da renovação diretamente pela Cakto ou com nosso suporte, mantendo o uso ativo até o fim do período já pago.
                    </p>
                  </div>
                </div>
              </motion.div>
            </div>
          </section>

          {/* 9. FAQ */}
          <section id="faq" className="border-t border-white/10 bg-[#080808] py-16 sm:py-24">
            <div className="max-w-3xl mx-auto px-4 sm:px-6">
              <div className="mb-10">
                <p className="text-xs font-semibold tracking-wider text-[#FF8A30] uppercase mb-2">
                  Perguntas Frequentes
                </p>
                <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#F5F5F5] tracking-tight">
                  Esclareça suas dúvidas antes de assinar
                </h2>
              </div>

              <div className="divide-y divide-white/10 border-y border-white/10">
                {FAQ_ITEMS.map((item, idx) => {
                  const isOpen = openFaqIdx === idx;
                  return (
                    <div key={item.q} className="py-5">
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                        aria-expanded={isOpen}
                        className="w-full flex items-center justify-between gap-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6200] rounded"
                      >
                        <span className="font-display text-sm sm:text-base font-semibold text-[#F5F5F5]">
                          {item.q}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 text-[#FF8A30] shrink-0 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <p className="mt-3 text-sm text-[#A9ABB3] leading-relaxed">{item.a}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 10. CTA FINAL */}
          <section className="border-t border-white/10 bg-[#080808] py-16 sm:py-24">
            <div className="max-w-5xl mx-auto px-4 sm:px-6">
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={REVEAL_TRANSITION}
                className="relative overflow-hidden bg-[#171719] border border-white/10 rounded-2xl p-8 sm:p-14 text-center"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[240px] rounded-full opacity-25 blur-[90px]"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(255,98,0,0.6) 0%, rgba(255,138,48,0.12) 60%, transparent 80%)',
                  }}
                />

                <div className="relative z-10 max-w-3xl mx-auto space-y-6">
                  <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#F5F5F5] text-balance">
                    Suas próximas propostas merecem uma apresentação à altura do seu trabalho.
                  </h2>
                  <p className="text-sm sm:text-base text-[#A9ABB3] max-w-2xl mx-auto leading-relaxed">
                    Organize suas informações, prepare documentos profissionais e mantenha sua rotina comercial mais simples.
                  </p>
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-4">
                    {renderCheckoutCTA(
                      'Começar por R$ 97/mês',
                      'inline-flex items-center justify-center gap-2.5 px-7 py-4 text-sm sm:text-base font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg transition-all shadow-[0_0_32px_rgba(255,98,0,0.24)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A30]'
                    )}
                    <button
                      type="button"
                      onClick={onLoginCTA}
                      className="px-5 py-4 text-sm font-medium text-[#F5F5F5] border border-white/15 hover:border-[#FF6200]/50 rounded-lg transition-colors"
                    >
                      {isAuthenticated ? 'Acessar meu painel' : 'Já sou assinante'}
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          </section>
        </main>

        {/* 11. FOOTER */}
        <footer className="border-t border-white/10 bg-[#080808]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-12 gap-8 items-start text-xs text-[#A9ABB3]">
            <div className="md:col-span-5 space-y-2">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded bg-[#FF6200] flex items-center justify-center shrink-0"
                >
                  <span className="w-2.5 h-2.5 border-2 border-[#080808] rounded-xs rotate-12 block" />
                </span>
                <span className="font-display text-sm font-bold text-[#F5F5F5]">
                  Flow Propostas
                </span>
              </div>
              <p className="text-[#A9ABB3]">Um produto Flow Genius</p>
              <p className="text-[#A9ABB3]/80 leading-relaxed max-w-sm">
                Automação e inteligência artificial aplicada para negócios. Software por assinatura para criação, edição e exportação de propostas comerciais.
              </p>
            </div>

            <div className="md:col-span-3 space-y-2">
              <p className="font-semibold text-[#F5F5F5]">Navegação</p>
              <div className="flex flex-col space-y-1.5">
                <a href="#solucao" className="hover:text-[#F5F5F5] transition-colors">
                  Como Funciona
                </a>
                <a href="#funcionalidades" className="hover:text-[#F5F5F5] transition-colors">
                  Funcionalidades
                </a>
                <a href="#demonstracao" className="hover:text-[#F5F5F5] transition-colors">
                  Demonstração
                </a>
                <a href="#precos" className="hover:text-[#F5F5F5] transition-colors">
                  Preços
                </a>
                <a href="#faq" className="hover:text-[#F5F5F5] transition-colors">
                  Dúvidas
                </a>
              </div>
            </div>

            <div className="md:col-span-4 space-y-2">
              <p className="font-semibold text-[#F5F5F5]">Institucional & Acesso</p>
              <div className="flex flex-col items-start space-y-1.5">
                <button
                  type="button"
                  onClick={() => setLegalModal('terms')}
                  className="hover:text-[#F5F5F5] transition-colors"
                >
                  Termos de Uso
                </button>
                <button
                  type="button"
                  onClick={() => setLegalModal('privacy')}
                  className="hover:text-[#F5F5F5] transition-colors"
                >
                  Política de Privacidade
                </button>
                <button
                  type="button"
                  onClick={() => setLegalModal('contact')}
                  className="hover:text-[#F5F5F5] transition-colors"
                >
                  Contato
                </button>
                <button
                  type="button"
                  onClick={onLoginCTA}
                  className="font-semibold text-[#FF8A30] hover:text-[#F5F5F5] transition-colors pt-1"
                >
                  {isAuthenticated ? 'Acessar painel do assinante' : 'Acesso do assinante'}
                </button>
              </div>
            </div>
          </div>
        </footer>

        {/* Modal Checkout em Configuração (exibido somente se CHECKOUT_CAKTO_URL estiver ausente/inválida) */}
        {!checkoutUrl && checkoutNoticeOpen && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="max-w-md w-full bg-[#171719] border border-white/15 rounded-xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-[#F5F5F5]">
                  Checkout em configuração
                </h3>
                <button
                  type="button"
                  onClick={() => setCheckoutNoticeOpen(false)}
                  aria-label="Fechar"
                  className="p-1 text-[#A9ABB3] hover:text-[#F5F5F5]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-sm text-[#A9ABB3] leading-relaxed">
                O link oficial de pagamento recorrente da Cakto (<code className="font-mono text-xs text-[#FF8A30]">CHECKOUT_CAKTO_URL</code>) ainda não foi configurado neste ambiente. Nenhum pagamento é simulado ou redirecionado para links fictícios.
              </p>
              <p className="text-xs text-[#A9ABB3]/80 leading-relaxed">
                Se você já possui uma assinatura ativa ou acesso liberado pela administração, entre na área do assinante abaixo.
              </p>
              <div className="pt-2 flex flex-wrap justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setCheckoutNoticeOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#F5F5F5] bg-[#080808] border border-white/15 rounded-lg hover:border-white/30"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCheckoutNoticeOpen(false);
                    onLoginCTA();
                  }}
                  className="px-4 py-2 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg"
                >
                  {isAuthenticated ? 'Ir para o painel' : 'Já sou assinante · Entrar'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Termos / Privacidade / Contato */}
        {legalModal && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="max-w-lg w-full bg-[#171719] border border-white/15 rounded-xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-[#F5F5F5]">
                  {legalModal === 'terms'
                    ? 'Termos de Uso — Flow Propostas'
                    : legalModal === 'privacy'
                    ? 'Política de Privacidade (LGPD) — Flow Propostas'
                    : 'Contato — Flow Genius'}
                </h3>
                <button
                  type="button"
                  onClick={() => setLegalModal(null)}
                  aria-label="Fechar"
                  className="p-1 text-[#A9ABB3] hover:text-[#F5F5F5]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {legalModal === 'terms' ? (
                <div className="space-y-3 text-sm text-[#A9ABB3] leading-relaxed">
                  <p>
                    <strong className="text-[#F5F5F5]">1. Objeto:</strong> O Flow Propostas é um software online (SaaS) desenvolvido pela Flow Genius para criação, edição e exportação de propostas comerciais com apoio de inteligência artificial. Não constitui curso, mentoria ou consultoria jurídica.
                  </p>
                  <p>
                    <strong className="text-[#F5F5F5]">2. Assinatura e Franquia:</strong> A assinatura mensal recorrente de R$ 97,00/mês pela Cakto inclui franquia mensal de até {monthlyLimit} gerações com IA por ciclo pago confirmado, renovada sem acúmulo entre meses.
                  </p>
                  <p>
                    <strong className="text-[#F5F5F5]">3. Cancelamento:</strong> O assinante pode cancelar a renovação a qualquer momento antes da próxima cobrança pela Cakto ou suporte, mantendo acesso até o fim do período já pago.
                  </p>
                  <p>
                    <strong className="text-[#F5F5F5]">4. Revisão Final:</strong> Cabe ao assinante revisar integralmente preços, prazos, entregáveis e condições antes do envio final aos seus clientes.
                  </p>
                </div>
              ) : legalModal === 'privacy' ? (
                <div className="space-y-3 text-sm text-[#A9ABB3] leading-relaxed">
                  <p>
                    <strong className="text-[#F5F5F5]">1. Dados Armazenados:</strong> Guardamos dados de autenticação, perfil da empresa, propostas salvas por você e status da assinatura vinculado ao e-mail da conta.
                  </p>
                  <p>
                    <strong className="text-[#F5F5F5]">2. Isolamento:</strong> Cada usuário acessa exclusivamente suas próprias propostas e configurações no banco de dados.
                  </p>
                  <p>
                    <strong className="text-[#F5F5F5]">3. Segurança:</strong> As chamadas à inteligência artificial ocorrem exclusivamente no servidor com chaves protegidas, nunca expostas no navegador.
                  </p>
                  <p>
                    <strong className="text-[#F5F5F5]">4. Direitos (LGPD):</strong> Na aba Empresa do painel, o assinante pode exportar seus dados em JSON ou excluir definitivamente propostas, perfil e conta.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 text-sm text-[#A9ABB3] leading-relaxed">
                  <p>
                    O <strong className="text-[#F5F5F5]">Flow Propostas</strong> é desenvolvido e operado pela <strong className="text-[#F5F5F5]">Flow Genius</strong> (automação e inteligência artificial para negócios).
                  </p>
                  <div className="p-4 bg-[#080808] border border-white/10 rounded-lg space-y-1.5">
                    <p className="text-xs text-[#A9ABB3]">Site institucional</p>
                    <a
                      href="https://www.flowgenius.com.br/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-medium text-[#FF8A30] hover:underline"
                    >
                      https://www.flowgenius.com.br/
                    </a>
                  </div>
                  <p className="text-xs text-[#A9ABB3]/80">
                    Para suporte à sua assinatura ou solicitações de privacidade, acesse a área do assinante ou o portal da Flow Genius.
                  </p>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setLegalModal(null)}
                  className="px-4 py-2 text-sm font-semibold text-[#080808] bg-[#FF6200] hover:bg-[#FF8A30] rounded-lg"
                >
                  Entendi
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </MotionConfig>
  );
};
