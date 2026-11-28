import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Loader2,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  TONE_LABELS,
  type CompanyProfile,
  type Proposal,
  type ProposalTone,
  type UserAccount,
} from '../types/proposal';
import {
  deleteAllUserDataAndAccount,
  deleteCompanyProfile,
  saveCompanyProfile,
} from '../services/firestoreService';

interface CompanyProfileViewProps {
  user: User;
  account: UserAccount | null;
  companyProfile: CompanyProfile | null;
  proposals: Proposal[];
  onSaved: (profile: CompanyProfile | null) => void;
}

export const CompanyProfileView: React.FC<CompanyProfileViewProps> = ({
  user,
  account,
  companyProfile,
  proposals,
  onSaved,
}) => {
  const [companyName, setCompanyName] = useState('');
  const [tagline, setTagline] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [cityState, setCityState] = useState('');
  const [aboutSummary, setAboutSummary] = useState('');
  const [defaultTone, setDefaultTone] = useState<ProposalTone>('profissional');
  const [defaultValidityDays, setDefaultValidityDays] = useState(15);
  const [defaultPaymentTerms, setDefaultPaymentTerms] = useState('');

  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [deleteProfileConfirm, setDeleteProfileConfirm] = useState(false);
  const [deleteAccountModal, setDeleteAccountModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingPrivacy, setDeletingPrivacy] = useState(false);

  useEffect(() => {
    if (companyProfile) {
      setCompanyName(companyProfile.companyName || '');
      setTagline(companyProfile.tagline || '');
      setCnpj(companyProfile.cnpj || '');
      setEmail(companyProfile.email || user.email || '');
      setPhone(companyProfile.phone || '');
      setWebsite(companyProfile.website || '');
      setCityState(companyProfile.cityState || '');
      setAboutSummary(companyProfile.aboutSummary || '');
      setDefaultTone(companyProfile.defaultTone || 'profissional');
      setDefaultValidityDays(companyProfile.defaultValidityDays || 15);
      setDefaultPaymentTerms(companyProfile.defaultPaymentTerms || '');
    } else if (user.email) {
      setEmail(user.email);
    }
  }, [companyProfile, user.email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) {
      setErrorMsg('O nome da empresa é obrigatório.');
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const payload = {
        companyName: companyName.trim(),
        tagline: tagline.trim(),
        cnpj: cnpj.trim(),
        email: email.trim(),
        phone: phone.trim(),
        website: website.trim(),
        cityState: cityState.trim(),
        aboutSummary: aboutSummary.trim(),
        defaultTone,
        defaultValidityDays: Math.max(1, Math.min(365, Number(defaultValidityDays) || 15)),
        defaultPaymentTerms: defaultPaymentTerms.trim(),
      };
      await saveCompanyProfile(user.uid, payload);
      onSaved({
        ownerId: user.uid,
        ...payload,
        updatedAt: new Date(),
      });
      setSuccessMsg('Perfil da empresa e padrões comerciais atualizados.');
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Falha ao salvar perfil da empresa.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleExportMyData = () => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      account,
      companyProfile,
      proposals,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `flow-propostas-dados-${user.uid.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteCompanyProfile = async () => {
    setDeletingPrivacy(true);
    setErrorMsg(null);
    try {
      await deleteCompanyProfile(user.uid);
      setCompanyName('');
      setTagline('');
      setCnpj('');
      setPhone('');
      setWebsite('');
      setCityState('');
      setAboutSummary('');
      setDefaultPaymentTerms('');
      onSaved(null);
      setDeleteProfileConfirm(false);
      setSuccessMsg('Dados institucionais da empresa excluídos.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao excluir perfil da empresa.');
    } finally {
      setDeletingPrivacy(false);
    }
  };

  const handleDeleteAccountAndAllData = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'EXCLUIR') return;
    setDeletingPrivacy(true);
    setErrorMsg(null);
    try {
      await deleteAllUserDataAndAccount(user, proposals);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/requires-recent-login') {
        setErrorMsg(
          'Os dados do banco foram removidos, mas para excluir o login por segurança é necessário sair e entrar novamente na conta antes de concluir a exclusão do usuário.'
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Falha ao excluir conta.');
      }
      setDeleteAccountModal(false);
    } finally {
      setDeletingPrivacy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Perfil da Empresa e Configurações
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Os dados abaixo preenchem automaticamente o assistente de novas propostas e garantem consistência institucional.
        </p>
      </div>

      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-sm text-red-800">
          <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2.5 text-sm text-emerald-800">
          <Check className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              Nome da empresa prestadora *
            </label>
            <input
              type="text"
              maxLength={120}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Ex.: Flow Genius"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              CNPJ (opcional)
            </label>
            <input
              type="text"
              maxLength={32}
              value={cnpj}
              onChange={(e) => setCnpj(e.target.value)}
              placeholder="00.000.000/0001-00"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              Especialidade / Posicionamento curto
            </label>
            <input
              type="text"
              maxLength={180}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Ex.: Inteligência Artificial, Automação e Sistemas Empresariais"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              E-mail comercial
            </label>
            <input
              type="email"
              maxLength={120}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="contato@empresa.com.br"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              WhatsApp / Telefone
            </label>
            <input
              type="text"
              maxLength={40}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(41) 99999-0000"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              Site oficial
            </label>
            <input
              type="text"
              maxLength={160}
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://www.empresa.com.br"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              Cidade / Estado
            </label>
            <input
              type="text"
              maxLength={100}
              value={cityState}
              onChange={(e) => setCityState(e.target.value)}
              placeholder="Curitiba, PR"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-sm font-medium text-slate-800">
              Resumo institucional para apresentação nas propostas
            </label>
            <span className="text-xs font-mono-tabular text-slate-400">
              {aboutSummary.length}/1200
            </span>
          </div>
          <textarea
            rows={4}
            maxLength={1200}
            value={aboutSummary}
            onChange={(e) => setAboutSummary(e.target.value)}
            placeholder="Descreva brevemente o foco de atuação da sua empresa. A IA usará apenas fatos informados aqui."
            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
          />
        </div>

        <hr className="border-slate-200" />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              Tom de comunicação padrão
            </label>
            <select
              value={defaultTone}
              onChange={(e) => setDefaultTone(e.target.value as ProposalTone)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {(Object.keys(TONE_LABELS) as ProposalTone[]).map((t) => (
                <option key={t} value={t}>
                  {TONE_LABELS[t].title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              Validade padrão (dias corridos)
            </label>
            <input
              type="number"
              min={1}
              max={365}
              value={defaultValidityDays}
              onChange={(e) => setDefaultValidityDays(Number(e.target.value) || 15)}
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              Condições de pagamento padrão
            </label>
            <input
              type="text"
              maxLength={400}
              value={defaultPaymentTerms}
              onChange={(e) => setDefaultPaymentTerms(e.target.value)}
              placeholder="Ex.: 50% na aprovação e 50% na entrega final"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Salvar configurações
          </button>
        </div>
      </form>

      {/* Privacidade, Portabilidade e Exclusão de Dados (LGPD) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
        <div>
          <p className="text-xs font-medium text-slate-500">Privacidade e Conformidade (LGPD)</p>
          <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
            Controle sobre seus dados
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Exporte uma cópia estruturada de todas as suas propostas e configurações ou remova seus dados da plataforma quando desejar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportMyData}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Download className="w-4 h-4" />
            Exportar meus dados (JSON)
          </button>

          {companyProfile && (
            <button
              type="button"
              onClick={() => setDeleteProfileConfirm(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Trash2 className="w-4 h-4" />
              Limpar perfil da empresa
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setDeleteConfirmText('');
              setDeleteAccountModal(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
          >
            <ShieldAlert className="w-4 h-4" />
            Excluir todas as propostas e conta
          </button>
        </div>
      </section>

      {/* Modal confirmar limpar perfil */}
      {deleteProfileConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-lg font-semibold text-slate-900">
              Excluir perfil da empresa?
            </h3>
            <p className="text-sm text-slate-600 mt-2">
              Os dados institucionais salvos em sua conta serão apagados. Suas propostas já criadas serão mantidas.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteProfileConfirm(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingPrivacy}
                onClick={handleDeleteCompanyProfile}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50"
              >
                Confirmar exclusão
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal exclusão total LGPD */}
      {deleteAccountModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-lg font-semibold text-red-700">
              Excluir todas as propostas e encerrar conta
            </h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Esta ação apagará permanentemente suas <span className="font-semibold">{proposals.length} propostas</span>, o perfil da empresa e sua conta de acesso. Digite <span className="font-mono font-semibold">EXCLUIR</span> para confirmar.
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="Digite EXCLUIR"
              className="mt-4 w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={deletingPrivacy}
                onClick={() => setDeleteAccountModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  deletingPrivacy || deleteConfirmText.trim().toUpperCase() !== 'EXCLUIR'
                }
                onClick={handleDeleteAccountAndAllData}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50"
              >
                {deletingPrivacy && <Loader2 className="w-4 h-4 animate-spin" />}
                Apagar tudo definitivamente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
