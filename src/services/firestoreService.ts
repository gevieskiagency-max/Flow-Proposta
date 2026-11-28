import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { deleteUser, type User } from 'firebase/auth';
import { db, OperationType, handleFirestoreError } from '../lib/firebase';
import type {
  AdminOverviewResponse,
  AdminUserDetailResponse,
  CaktoReconcileResult,
  CompanyProfile,
  InviteStatus,
  PlanStatus,
  PlatformSettings,
  Proposal,
  ProposalInput,
  ProposalMessages,
  ProposalSections,
  ProposalStatus,
  UserAccount,
} from '../types/proposal';

function toDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
}

function mapUserAccount(d: Record<string, unknown>, fallbackUid: string): UserAccount {
  const rawStatus = String(d.planStatus || 'pendente_pagamento');
  const validStatuses: PlanStatus[] = [
    'pendente_pagamento',
    'ativo',
    'atrasado',
    'recusado',
    'expirado',
    'cancelado',
    'reembolsado',
    'chargeback',
  ];
  const mappedStatus: PlanStatus = validStatuses.includes(rawStatus as PlanStatus)
    ? (rawStatus as PlanStatus)
    : 'pendente_pagamento';

  return {
    uid: String(d.uid || fallbackUid),
    email: String(d.email || ''),
    displayName: String(d.displayName || 'Usuário'),
    role:
      d.role === 'super_admin'
        ? 'super_admin'
        : d.role === 'admin'
        ? 'admin'
        : 'user',
    accountStatus: d.accountStatus === 'bloqueado' ? 'bloqueado' : 'ativo',
    blockedReason: d.blockedReason ? String(d.blockedReason) : '',
    blockedAtMs: Number(d.blockedAtMs ?? 0),
    blockedBy: d.blockedBy ? String(d.blockedBy) : '',
    planTier: 'mensal',
    planStatus: mappedStatus,
    accessType:
      d.accessType === 'assinatura_cakto' || d.accessType === 'cortesia_teste'
        ? d.accessType
        : 'nenhum',
    courtesyActive: Boolean(d.courtesyActive),
    courtesyExpiresAtMs: Number(d.courtesyExpiresAtMs ?? 0),
    courtesyReason: d.courtesyReason ? String(d.courtesyReason) : '',
    caktoSubscriptionId: d.caktoSubscriptionId ? String(d.caktoSubscriptionId) : '',
    caktoCustomerId: d.caktoCustomerId ? String(d.caktoCustomerId) : '',
    caktoStatus: d.caktoStatus ? String(d.caktoStatus) : 'none',
    planExpiresAtMs: Number(d.planExpiresAtMs ?? 0),
    activatedAtMs: Number(d.activatedAtMs ?? 0),
    lastAccessAtMs: Number(d.lastAccessAtMs ?? 0),
    billingProvider: d.billingProvider ? String(d.billingProvider) : 'cakto',
    lastCycleId: d.lastCycleId ? String(d.lastCycleId) : '',
    accountActivated: Boolean(d.accountActivated ?? true),
    inviteStatus: (['none', 'sent', 'failed', 'unconfigured', 'activated'].includes(
      String(d.inviteStatus || '')
    )
      ? String(d.inviteStatus)
      : 'none') as InviteStatus,
    inviteSentAtMs: Number(d.inviteSentAtMs ?? 0),
    generationsUsed: Number(d.generationsUsed ?? 0),
    generationLimit: Number(d.generationLimit ?? 50),
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

export function generateSafeId(prefix = 'prop'): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${random}`;
}

export function sanitizeProposalInput(input: ProposalInput): ProposalInput {
  const cleanDeliverables = input.deliverables
    .map((item) => item.trim().slice(0, 220))
    .filter((item) => item.length > 0)
    .slice(0, 25);

  return {
    providerCompany: input.providerCompany.trim().slice(0, 120) || 'Minha Empresa',
    providerContact: (input.providerContact || '').trim().slice(0, 200),
    clientName: input.clientName.trim().slice(0, 120) || 'Cliente',
    clientCompany: (input.clientCompany || '').trim().slice(0, 120),
    serviceName: input.serviceName.trim().slice(0, 140) || 'Serviço',
    serviceDescription: input.serviceDescription.trim().slice(0, 2500) || '-',
    deliverables:
      cleanDeliverables.length > 0 ? cleanDeliverables : ['Entrega principal do projeto'],
    objective: input.objective.trim().slice(0, 2000) || '-',
    priceBRL: Math.max(0, Math.min(100000000, Number(input.priceBRL) || 0)),
    deadline: input.deadline.trim().slice(0, 120) || 'A combinar',
    paymentTerms: input.paymentTerms.trim().slice(0, 500) || 'A combinar',
    validity: input.validity.trim().slice(0, 120) || '15 dias corridos',
    notes: (input.notes || '').trim().slice(0, 1500),
    tone: input.tone,
  };
}

export function sanitizeProposalSections(sections: ProposalSections): ProposalSections {
  return {
    coverSubtitle: (sections.coverSubtitle || '').trim().slice(0, 300),
    companyPresentation: (sections.companyPresentation || '').trim().slice(0, 3000),
    contextAndObjective: (sections.contextAndObjective || '').trim().slice(0, 3000),
    solutionDescription: (sections.solutionDescription || '').trim().slice(0, 4000),
    scopeNarrative: (sections.scopeNarrative || '').trim().slice(0, 4000),
    investmentNotes: (sections.investmentNotes || '').trim().slice(0, 2000),
    timelineNotes: (sections.timelineNotes || '').trim().slice(0, 2000),
    commercialConditions: (sections.commercialConditions || '').trim().slice(0, 2500),
    nextSteps: (sections.nextSteps || '').trim().slice(0, 2500),
    companyContacts: (sections.companyContacts || '').trim().slice(0, 1500),
  };
}

export function sanitizeProposalMessages(messages: ProposalMessages): ProposalMessages {
  return {
    whatsappSend: (messages.whatsappSend || '').trim().slice(0, 2000),
    politeFollowUp: (messages.politeFollowUp || '').trim().slice(0, 2000),
    negotiationResume: (messages.negotiationResume || '').trim().slice(0, 2000),
  };
}

export async function ensureUserAccount(user: User): Promise<UserAccount> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const raw = snap.data() as Record<string, unknown>;
      if (
        !('planTier' in raw) ||
        !('planStatus' in raw) ||
        !('planExpiresAtMs' in raw)
      ) {
        await updateDoc(ref, {
          planTier: 'mensal',
          planStatus: 'pendente_pagamento',
          planExpiresAtMs: 0,
          updatedAt: serverTimestamp(),
        });
        return mapUserAccount(
          {
            ...raw,
            planTier: 'mensal',
            planStatus: 'pendente_pagamento',
            planExpiresAtMs: 0,
          },
          user.uid
        );
      }

      // Safely update lastAccessAtMs for active verified sessions
      const lastAccess = Number(raw.lastAccessAtMs || 0);
      const canSafelyTouchAccess =
        user.emailVerified &&
        raw.accountStatus !== 'bloqueado' &&
        'createdAt' in raw &&
        'generationsUsed' in raw &&
        'generationLimit' in raw &&
        Date.now() - lastAccess > 60_000;

      if (canSafelyTouchAccess) {
        updateDoc(ref, {
          lastAccessAtMs: Date.now(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      return mapUserAccount(raw, user.uid);
    }

    const settings = await getPlatformSettings();
    if (!settings.allowNewRegistrations) {
      throw new Error(
        'Novos cadastros estão temporariamente suspensos pelo administrador da plataforma.'
      );
    }

    const defaultLimit = Math.min(
      500,
      Math.max(1, Math.round(settings.defaultGenerationLimit || 50))
    );
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Usuário').slice(0, 120);
    const email = (user.email || 'usuario@exemplo.com').toLowerCase().slice(0, 160);

    // Public signup NEVER assigns admin role
    await setDoc(ref, {
      uid: user.uid,
      email,
      displayName,
      role: 'user',
      accountStatus: 'ativo',
      planTier: 'mensal',
      planStatus: 'pendente_pagamento',
      accessType: 'nenhum',
      courtesyActive: false,
      courtesyExpiresAtMs: 0,
      caktoStatus: 'none',
      planExpiresAtMs: 0,
      lastAccessAtMs: Date.now(),
      billingProvider: 'cakto',
      lastCycleId: '',
      accountActivated: true,
      inviteStatus: 'activated',
      inviteSentAtMs: 0,
      generationsUsed: 0,
      generationLimit: defaultLimit,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: user.uid,
      email,
      displayName,
      role: 'user',
      accountStatus: 'ativo',
      planTier: 'mensal',
      planStatus: 'pendente_pagamento',
      accessType: 'nenhum',
      courtesyActive: false,
      courtesyExpiresAtMs: 0,
      caktoStatus: 'none',
      planExpiresAtMs: 0,
      lastAccessAtMs: Date.now(),
      billingProvider: 'cakto',
      lastCycleId: '',
      accountActivated: true,
      inviteStatus: 'activated',
      inviteSentAtMs: 0,
      generationsUsed: 0,
      generationLimit: defaultLimit,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('Novos cadastros estão temporariamente suspensos')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function verifyServerSessionRole(
  user: User,
  forceRefresh = false
): Promise<{
  isAdmin: boolean;
  isSuperAdmin: boolean;
  role: 'SUPER_ADMIN' | 'USER';
  customClaimRole: string | null;
  blocked: boolean;
  blockedReason: string;
}> {
  try {
    const idToken = await user.getIdToken(forceRefresh);
    const res = await fetch('/api/auth/session', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) {
      return {
        isAdmin: false,
        isSuperAdmin: false,
        role: 'USER',
        customClaimRole: null,
        blocked: false,
        blockedReason: '',
      };
    }
    const data = (await res.json()) as {
      isAdmin?: boolean;
      isSuperAdmin?: boolean;
      role?: string;
      customClaimRole?: string | null;
      blocked?: boolean;
      blockedReason?: string;
    };
    const isSuper = Boolean(
      (data.isSuperAdmin || data.isAdmin) && data.role === 'SUPER_ADMIN'
    );
    return {
      isAdmin: isSuper,
      isSuperAdmin: isSuper,
      role: isSuper ? 'SUPER_ADMIN' : 'USER',
      customClaimRole: data.customClaimRole || null,
      blocked: Boolean(data.blocked),
      blockedReason: String(data.blockedReason || ''),
    };
  } catch {
    return {
      isAdmin: false,
      isSuperAdmin: false,
      role: 'USER',
      customClaimRole: null,
      blocked: false,
      blockedReason: '',
    };
  }
}

export function subscribeUserAccount(
  uid: string,
  onData: (account: UserAccount) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) return;
      onData(mapUserAccount(snap.data() as Record<string, unknown>, uid));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeUserProposals(
  uid: string,
  onData: (proposals: Proposal[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'proposals';
  const q = query(collection(db, 'proposals'), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Proposal[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: String(d.ownerId),
          status: (d.status as ProposalStatus) || 'rascunho',
          input: d.input as ProposalInput,
          sections: d.sections as ProposalSections,
          messages: d.messages as ProposalMessages,
          aiGenerated: Boolean(d.aiGenerated),
          aiModel: String(d.aiModel || ''),
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      });

      items.sort((a, b) => {
        const ta = a.updatedAt ? a.updatedAt.getTime() : 0;
        const tb = b.updatedAt ? b.updatedAt.getTime() : 0;
        return tb - ta;
      });

      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function getProposalById(proposalId: string): Promise<Proposal | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(proposalId)) {
    throw new Error('Identificador de proposta inválido.');
  }
  const path = `proposals/${proposalId}`;
  try {
    const snap = await getDoc(doc(db, 'proposals', proposalId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: snap.id,
      ownerId: String(d.ownerId),
      status: (d.status as ProposalStatus) || 'rascunho',
      input: d.input as ProposalInput,
      sections: d.sections as ProposalSections,
      messages: d.messages as ProposalMessages,
      aiGenerated: Boolean(d.aiGenerated),
      aiModel: String(d.aiModel || ''),
      createdAt: toDate(d.createdAt),
      updatedAt: toDate(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createProposal(
  uid: string,
  payload: {
    id?: string;
    status: ProposalStatus;
    input: ProposalInput;
    sections: ProposalSections;
    messages: ProposalMessages;
    aiGenerated: boolean;
    aiModel: string;
  }
): Promise<string> {
  const id = payload.id || generateSafeId('prop');
  const path = `proposals/${id}`;
  const cleanModel = (payload.aiModel || '').slice(0, 80);
  try {
    await setDoc(doc(db, 'proposals', id), {
      id,
      ownerId: uid,
      status: payload.status,
      input: sanitizeProposalInput(payload.input),
      sections: sanitizeProposalSections(payload.sections),
      messages: sanitizeProposalMessages(payload.messages),
      aiGenerated: payload.aiGenerated,
      aiModel: cleanModel,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    // Sync privacy-safe proposal metadata (zero commercial contents) for owner/admin counting
    await setDoc(doc(db, 'proposalMeta', id), {
      id,
      ownerId: uid,
      status: payload.status,
      aiGenerated: payload.aiGenerated,
      aiModel: cleanModel,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProposal(
  proposalId: string,
  payload: {
    status: ProposalStatus;
    input: ProposalInput;
    sections: ProposalSections;
    messages: ProposalMessages;
    aiGenerated: boolean;
    aiModel: string;
  }
): Promise<void> {
  const path = `proposals/${proposalId}`;
  const cleanModel = (payload.aiModel || '').slice(0, 80);
  try {
    await updateDoc(doc(db, 'proposals', proposalId), {
      status: payload.status,
      input: sanitizeProposalInput(payload.input),
      sections: sanitizeProposalSections(payload.sections),
      messages: sanitizeProposalMessages(payload.messages),
      aiGenerated: payload.aiGenerated,
      aiModel: cleanModel,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'proposalMeta', proposalId), {
      status: payload.status,
      aiGenerated: payload.aiGenerated,
      aiModel: cleanModel,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function duplicateProposal(uid: string, source: Proposal): Promise<string> {
  const copiedInput: ProposalInput = {
    ...source.input,
    serviceName: `${source.input.serviceName} (Cópia)`.slice(0, 140),
  };
  return createProposal(uid, {
    status: 'rascunho',
    input: copiedInput,
    sections: source.sections,
    messages: source.messages,
    aiGenerated: source.aiGenerated,
    aiModel: source.aiModel,
  });
}

export async function removeProposal(proposalId: string): Promise<void> {
  const path = `proposals/${proposalId}`;
  try {
    await deleteDoc(doc(db, 'proposals', proposalId));
    await deleteDoc(doc(db, 'proposalMeta', proposalId)).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function getCompanyProfile(uid: string): Promise<CompanyProfile | null> {
  const path = `companyProfiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'companyProfiles', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      ownerId: String(d.ownerId),
      companyName: String(d.companyName || ''),
      tagline: d.tagline ? String(d.tagline) : '',
      cnpj: d.cnpj ? String(d.cnpj) : '',
      email: d.email ? String(d.email) : '',
      phone: d.phone ? String(d.phone) : '',
      website: d.website ? String(d.website) : '',
      cityState: d.cityState ? String(d.cityState) : '',
      aboutSummary: d.aboutSummary ? String(d.aboutSummary) : '',
      defaultTone: (d.defaultTone as CompanyProfile['defaultTone']) || 'profissional',
      defaultValidityDays: Number(d.defaultValidityDays ?? 15),
      defaultPaymentTerms: d.defaultPaymentTerms ? String(d.defaultPaymentTerms) : '',
      updatedAt: toDate(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCompanyProfile(
  uid: string,
  profile: Omit<CompanyProfile, 'ownerId' | 'updatedAt'>
): Promise<void> {
  const path = `companyProfiles/${uid}`;
  try {
    await setDoc(doc(db, 'companyProfiles', uid), {
      ownerId: uid,
      companyName: profile.companyName.trim().slice(0, 120) || 'Minha Empresa',
      tagline: (profile.tagline || '').trim().slice(0, 180),
      cnpj: (profile.cnpj || '').trim().slice(0, 32),
      email: (profile.email || '').trim().slice(0, 120),
      phone: (profile.phone || '').trim().slice(0, 40),
      website: (profile.website || '').trim().slice(0, 160),
      cityState: (profile.cityState || '').trim().slice(0, 100),
      aboutSummary: (profile.aboutSummary || '').trim().slice(0, 1200),
      defaultTone: profile.defaultTone,
      defaultValidityDays: Math.max(
        1,
        Math.min(365, Math.round(Number(profile.defaultValidityDays) || 15))
      ),
      defaultPaymentTerms: (profile.defaultPaymentTerms || '').trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCompanyProfile(uid: string): Promise<void> {
  const path = `companyProfiles/${uid}`;
  try {
    await deleteDoc(doc(db, 'companyProfiles', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteAllUserDataAndAccount(
  user: User,
  proposals: Proposal[]
): Promise<void> {
  for (const prop of proposals) {
    await removeProposal(prop.id);
  }
  try {
    await deleteDoc(doc(db, 'companyProfiles', user.uid));
  } catch {
    // Ignore if never created
  }
  const userPath = `users/${user.uid}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, userPath);
  }
  await deleteUser(user);
}

export async function getPlatformSettings(): Promise<PlatformSettings> {
  try {
    const snap = await getDoc(doc(db, 'platformSettings', 'global'));
    if (!snap.exists()) {
      return {
        defaultGenerationLimit: 50,
        maintenanceNotice: '',
        allowNewRegistrations: true,
        caktoProductId: '',
        caktoOfferId: '',
        updatedAt: null,
      };
    }
    const d = snap.data();
    return {
      defaultGenerationLimit: Number(d.defaultGenerationLimit ?? 50),
      maintenanceNotice: String(d.maintenanceNotice || ''),
      allowNewRegistrations: Boolean(d.allowNewRegistrations ?? true),
      caktoProductId: d.caktoProductId ? String(d.caktoProductId) : '',
      caktoOfferId: d.caktoOfferId ? String(d.caktoOfferId) : '',
      updatedAt: toDate(d.updatedAt),
    };
  } catch {
    return {
      defaultGenerationLimit: 50,
      maintenanceNotice: '',
      allowNewRegistrations: true,
      caktoProductId: '',
      caktoOfferId: '',
      updatedAt: null,
    };
  }
}

// ============================================================================
// Server-Authorized Admin API Client (always sends verified ID Token)
// ============================================================================

async function callAdminApi<T>(
  user: User,
  url: string,
  options?: RequestInit
): Promise<T> {
  const idToken = await user.getIdToken();
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(options?.headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (json as { error?: string }).error || `Falha na operação administrativa (${res.status}).`
    );
  }
  return json as T;
}

export async function fetchAdminOverview(user: User): Promise<AdminOverviewResponse> {
  return callAdminApi<AdminOverviewResponse>(user, '/api/admin/overview');
}

export async function fetchAdminUserDetail(
  user: User,
  targetUid: string
): Promise<AdminUserDetailResponse> {
  return callAdminApi<AdminUserDetailResponse>(
    user,
    `/api/admin/users/${encodeURIComponent(targetUid)}`
  );
}

export async function adminBlockUser(
  user: User,
  targetUid: string,
  blocked: boolean,
  reason: string
): Promise<{ ok: boolean; accountStatus: string }> {
  return callAdminApi(user, `/api/admin/users/${encodeURIComponent(targetUid)}/block`, {
    method: 'POST',
    body: JSON.stringify({ blocked, reason }),
  });
}

export async function adminGrantCredits(
  user: User,
  targetUid: string,
  amount: number,
  reason: string
): Promise<{ ok: boolean; newLimit: number }> {
  return callAdminApi(user, `/api/admin/users/${encodeURIComponent(targetUid)}/credits`, {
    method: 'POST',
    body: JSON.stringify({ amount, reason }),
  });
}

export async function adminUpdateCourtesy(
  user: User,
  targetUid: string,
  payload: {
    action: 'grant' | 'revoke';
    durationDays?: number;
    generationLimit?: number;
    reason: string;
  }
): Promise<{ ok: boolean; courtesyActive: boolean }> {
  return callAdminApi(user, `/api/admin/users/${encodeURIComponent(targetUid)}/courtesy`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminResendInvite(
  user: User,
  targetUid: string
): Promise<{ ok: boolean; sent: boolean; status: string; message: string }> {
  return callAdminApi(
    user,
    `/api/admin/users/${encodeURIComponent(targetUid)}/resend-invite`,
    { method: 'POST', body: JSON.stringify({}) }
  );
}

export async function adminSaveSettings(
  user: User,
  settings: {
    defaultGenerationLimit: number;
    maintenanceNotice: string;
    allowNewRegistrations: boolean;
    caktoProductId: string;
    caktoOfferId: string;
  }
): Promise<{ ok: boolean }> {
  return callAdminApi(user, '/api/admin/settings', {
    method: 'POST',
    body: JSON.stringify(settings),
  });
}

export async function adminRunCaktoDiagnostics(user: User): Promise<{
  ok: boolean;
  checkedAtMs: number;
  webhookUrl: string;
  checkoutUrlConfigured: boolean;
  caktoWebhookConfigured: boolean;
  serviceAccountConfigured: boolean;
  emailServiceConfigured: boolean;
  totalEventsReceived: number;
  failedEventsCount: number;
  lastEventStatus: string;
}> {
  return callAdminApi(user, '/api/admin/cakto/diagnostics', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function adminReprocessCaktoEvent(
  user: User,
  eventId: string
): Promise<{ ok: boolean; status?: string; reprocessedEventId?: string }> {
  return callAdminApi(
    user,
    `/api/admin/cakto/events/${encodeURIComponent(eventId)}/reprocess`,
    { method: 'POST', body: JSON.stringify({}) }
  );
}

export async function adminReconcilePayments(user: User): Promise<CaktoReconcileResult> {
  return callAdminApi<CaktoReconcileResult>(user, '/api/admin/cakto/reconcile', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}
