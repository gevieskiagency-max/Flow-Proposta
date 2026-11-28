import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { cert, initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  createFirestoreCaktoStore,
  dispatchActivationInvite,
  hashActivationToken,
  makeServerId,
  parseCaktoWebhookPayload,
  processCaktoWebhookEvent,
  verifyCaktoWebhookSignature,
} from './caktoService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

const DEFAULT_FIREBASE_PROJECT_ID = 'gen-lang-client-0485674020';
const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-c62ffc5f-ba13-4413-94da-19a0a9412d00';

function loadFirebaseConfig(): { projectId: string; databaseId: string } | null {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
    path.resolve(__dirname, 'firebase-applet-config.json'),
  ];

  for (const configPath of candidates) {
    try {
      if (!fs.existsSync(configPath)) continue;
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
      if (
        parsed.projectId &&
        parsed.projectId !== 'remixed-project-id' &&
        parsed.projectId.trim() !== ''
      ) {
        return {
          projectId: process.env.FIREBASE_PROJECT_ID?.trim() || parsed.projectId.trim(),
          databaseId:
            process.env.FIREBASE_DATABASE_ID?.trim() ||
            parsed.firestoreDatabaseId ||
            '(default)',
        };
      }
    } catch {
      // Try next candidate
    }
  }

  const envProjectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  let saProjectId = '';
  if (rawSa) {
    try {
      saProjectId = String((JSON.parse(rawSa) as { project_id?: unknown }).project_id || '').trim();
    } catch {
      saProjectId = '';
    }
  }

  return {
    projectId: envProjectId || saProjectId || DEFAULT_FIREBASE_PROJECT_ID,
    databaseId: process.env.FIREBASE_DATABASE_ID?.trim() || DEFAULT_FIRESTORE_DATABASE_ID,
  };
}

const firebaseCfg = loadFirebaseConfig();
let hasServiceAccountCreds = false;
if (firebaseCfg) {
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  let parsedSa: Record<string, unknown> | null = null;
  if (rawSa) {
    try {
      parsedSa = JSON.parse(rawSa) as Record<string, unknown>;
      hasServiceAccountCreds = true;
    } catch (err) {
      console.warn(
        '[Config] FIREBASE_SERVICE_ACCOUNT_JSON inválido:',
        err instanceof Error ? err.message : 'erro'
      );
    }
  }

  if (!getApps().length) {
    if (parsedSa) {
      initializeApp({
        projectId: firebaseCfg.projectId,
        credential: cert(parsedSa),
      });
    } else {
      initializeApp({ projectId: firebaseCfg.projectId });
    }
  } else {
    getApp();
  }
}

const DEFAULT_CHECKOUT_CAKTO_URL = 'https://pay.cakto.com.br/3dtrq7v_1383033';

function getSafeCheckoutCaktoUrl(): string {
  const envVal = process.env.CHECKOUT_CAKTO_URL;
  const raw = (envVal !== undefined ? envVal : DEFAULT_CHECKOUT_CAKTO_URL).trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function isCaktoWebhookConfigured(): boolean {
  return Boolean(process.env.CAKTO_WEBHOOK_SECRET?.trim());
}

function getMonthlyGenerationLimit(): number {
  const parsed = Number(process.env.MONTHLY_GENERATION_LIMIT || 50);
  if (!Number.isFinite(parsed)) return 50;
  return Math.max(1, Math.min(500, Math.round(parsed)));
}

function getAppPublicUrl(req?: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }
  if (req) {
    const rawProto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const proto = String(Array.isArray(rawProto) ? rawProto[0] : rawProto)
      .split(',')[0]
      .trim() || 'https';
    const rawHost = req.headers['x-forwarded-host'] || req.headers.host || '';
    const host = String(Array.isArray(rawHost) ? rawHost[0] : rawHost)
      .split(',')[0]
      .trim();
    if (host) return `${proto}://${host}`.replace(/\/+$/, '');
  }
  const vercelProdUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProdUrl) return `https://${vercelProdUrl}`.replace(/\/+$/, '');
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) return `https://${vercelUrl}`.replace(/\/+$/, '');
  return '';
}

function isEmailServiceConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getAdminFirestoreIfConfigured(): Firestore | null {
  if (!firebaseCfg || !hasServiceAccountCreds) return null;
  return getFirestore(getApp(), firebaseCfg.databaseId);
}

function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim().length > 0 && key !== 'MY_GEMINI_API_KEY');
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY não configurada no servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// ============================================================================
// Firestore Hybrid Adapter (Admin SDK when SA present, or Firestore REST w/ ID Token)
// ============================================================================

type FsValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null };

interface FirestoreRestDoc {
  name?: string;
  createTime?: string;
  updateTime?: string;
  fields?: Record<string, FsValue & Record<string, unknown>>;
}

function parseFsValue(v: Record<string, unknown> | undefined): unknown {
  if (!v) return undefined;
  if ('stringValue' in v) return String(v.stringValue ?? '');
  if ('integerValue' in v) return Number(v.integerValue ?? 0);
  if ('doubleValue' in v) return Number(v.doubleValue ?? 0);
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('timestampValue' in v) {
    const ms = Date.parse(String(v.timestampValue));
    return Number.isFinite(ms) ? ms : 0;
  }
  if ('nullValue' in v) return null;
  return undefined;
}

function restDocToPlain(docJson: FirestoreRestDoc): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const f = docJson.fields || {};
  for (const [k, val] of Object.entries(f)) {
    out[k] = parseFsValue(val);
  }
  if (docJson.name) {
    const parts = docJson.name.split('/');
    out._docId = parts[parts.length - 1];
  }
  if (docJson.updateTime) {
    out._updateTime = docJson.updateTime;
  }
  return out;
}

function adminDocToPlain(id: string, data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { _docId: id };
  for (const [k, val] of Object.entries(data)) {
    if (val instanceof Timestamp) {
      out[k] = val.toMillis();
    } else if (val instanceof Date) {
      out[k] = val.getTime();
    } else {
      out[k] = val;
    }
  }
  return out;
}

function toFsValue(val: unknown): FsValue {
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  return { nullValue: null };
}

function restBaseUrl(): string {
  if (!firebaseCfg) throw new Error('Firebase não configurado.');
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseCfg.projectId
  )}/databases/${encodeURIComponent(firebaseCfg.databaseId)}/documents`;
}

async function fsGetDoc(
  collectionName: string,
  docId: string,
  idToken?: string
): Promise<Record<string, unknown> | null> {
  const adminDb = getAdminFirestoreIfConfigured();
  if (adminDb) {
    const snap = await adminDb.collection(collectionName).doc(docId).get();
    if (!snap.exists) return null;
    return adminDocToPlain(snap.id, snap.data() || {});
  }
  if (!idToken) return null;
  const res = await fetch(
    `${restBaseUrl()}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`,
    { headers: { Authorization: `Bearer ${idToken}` } }
  );
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) {
    throw new Error(`Erro ao ler ${collectionName}/${docId} (${res.status})`);
  }
  return restDocToPlain((await res.json()) as FirestoreRestDoc);
}

async function fsListCollection(
  collectionName: string,
  idToken?: string,
  pageSize = 200
): Promise<Record<string, unknown>[]> {
  const adminDb = getAdminFirestoreIfConfigured();
  if (adminDb) {
    const snap = await adminDb.collection(collectionName).limit(pageSize).get();
    return snap.docs.map((d) => adminDocToPlain(d.id, d.data() || {}));
  }
  if (!idToken) return [];
  const res = await fetch(
    `${restBaseUrl()}/${encodeURIComponent(collectionName)}?pageSize=${pageSize}`,
    { headers: { Authorization: `Bearer ${idToken}` } }
  );
  if (res.status === 403 || res.status === 404) return [];
  if (!res.ok) {
    throw new Error(`Erro ao listar ${collectionName} (${res.status})`);
  }
  const json = (await res.json()) as { documents?: FirestoreRestDoc[] };
  return (json.documents || []).map(restDocToPlain);
}

async function fsWriteDoc(
  mode: 'create' | 'update' | 'upsert',
  collectionName: string,
  docId: string,
  fields: Record<string, unknown>,
  serverTimestampFields: string[],
  idToken?: string
): Promise<void> {
  const adminDb = getAdminFirestoreIfConfigured();
  if (adminDb) {
    const ref = adminDb.collection(collectionName).doc(docId);
    const data: Record<string, unknown> = { ...fields };
    for (const tf of serverTimestampFields) {
      data[tf] = FieldValue.serverTimestamp();
    }
    if (mode === 'update') {
      await ref.update(data);
    } else if (mode === 'create') {
      await ref.create(data);
    } else {
      await ref.set(data, { merge: true });
    }
    return;
  }

  if (!idToken || !firebaseCfg) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON ou sessão autenticada obrigatória.');
  }

  const docName = `projects/${firebaseCfg.projectId}/databases/${firebaseCfg.databaseId}/documents/${collectionName}/${docId}`;
  const encodedFields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(fields)) {
    encodedFields[k] = toFsValue(v);
  }
  const updateTransforms = serverTimestampFields.map((tf) => ({
    fieldPath: tf,
    setToServerValue: 'REQUEST_TIME',
  }));
  const maskFields = [...Object.keys(fields)];

  const writeObj: Record<string, unknown> = {
    update: { name: docName, fields: encodedFields },
    updateTransforms,
  };
  if (mode === 'update') {
    writeObj.updateMask = { fieldPaths: maskFields };
    writeObj.currentDocument = { exists: true };
  } else if (mode === 'create') {
    writeObj.currentDocument = { exists: false };
  }

  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseCfg.projectId
  )}/databases/${encodeURIComponent(firebaseCfg.databaseId)}/documents:commit`;

  const res = await fetch(commitUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ writes: [writeObj] }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Falha ao gravar ${collectionName}/${docId} (${res.status}): ${errText.slice(0, 220)}`);
  }
}

function makeLogId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

async function writeAuditLog(
  entry: {
    action: string;
    actorUid: string;
    actorEmail: string;
    targetUid?: string;
    targetEmail?: string;
    reason?: string;
    details: string;
  },
  idToken?: string
): Promise<void> {
  const id = makeLogId('audit');
  try {
    await fsWriteDoc(
      'create',
      'adminAuditLogs',
      id,
      {
        id,
        action: entry.action.slice(0, 80),
        actorUid: entry.actorUid.slice(0, 128),
        actorEmail: entry.actorEmail.slice(0, 160),
        targetUid: (entry.targetUid || '').slice(0, 128),
        targetEmail: (entry.targetEmail || '').slice(0, 160),
        reason: (entry.reason || '').slice(0, 300),
        details: entry.details.slice(0, 600),
      },
      ['createdAt'],
      idToken
    );
  } catch (err) {
    console.warn('[Audit] Falha ao gravar log:', err instanceof Error ? err.message : err);
  }
}

async function writeEmailLog(
  entry: {
    uid?: string;
    toEmail: string;
    type: string;
    provider: string;
    status: 'sent' | 'failed' | 'unconfigured';
    errorMessage?: string;
    actorUid?: string;
  },
  idToken?: string
): Promise<void> {
  const id = makeLogId('email');
  try {
    await fsWriteDoc(
      'create',
      'emailLogs',
      id,
      {
        id,
        uid: (entry.uid || '').slice(0, 128),
        toEmail: entry.toEmail.slice(0, 160),
        type: entry.type.slice(0, 60),
        provider: entry.provider.slice(0, 60),
        status: entry.status,
        errorMessage: (entry.errorMessage || '').slice(0, 400),
        actorUid: (entry.actorUid || '').slice(0, 128),
      },
      ['createdAt'],
      idToken
    );
  } catch (err) {
    console.warn('[EmailLog] Falha ao registrar log:', err instanceof Error ? err.message : err);
  }
}

async function sendActivationInviteEmail(params: {
  uid: string;
  toEmail: string;
  displayName: string;
  type: 'activation_invite' | 'password_reset';
  actorUid: string;
  appUrl: string;
  idToken?: string;
}): Promise<{ sent: boolean; status: 'sent' | 'failed' | 'unconfigured'; message: string }> {
  const adminDb = getAdminFirestoreIfConfigured();
  if (!adminDb || !hasServiceAccountCreds) {
    const msg =
      'FIREBASE_SERVICE_ACCOUNT_JSON não configurado para emitir token único de ativação no servidor.';
    await writeEmailLog(
      {
        uid: params.uid,
        toEmail: params.toEmail,
        type: params.type,
        provider: process.env.RESEND_API_KEY?.trim() ? 'resend' : 'none',
        status: 'unconfigured',
        errorMessage: msg,
        actorUid: params.actorUid,
      },
      params.idToken
    );
    return { sent: false, status: 'unconfigured', message: msg };
  }

  const store = createFirestoreCaktoStore({
    adminDb,
    hasServiceAccount: hasServiceAccountCreds,
    monthlyGenerationLimit: getMonthlyGenerationLimit(),
    expectedAmountBRL: Number(process.env.CAKTO_EXPECTED_AMOUNT_BRL || 97),
    expectedProductId: process.env.CAKTO_PRODUCT_ID?.trim() || '',
    expectedOfferId: process.env.CAKTO_OFFER_ID?.trim() || '',
    appUrl: params.appUrl,
    resendApiKey: process.env.RESEND_API_KEY?.trim() || '',
    emailFrom: process.env.EMAIL_FROM?.trim() || '',
  });

  const result = await dispatchActivationInvite({
    store,
    uid: params.uid,
    toEmail: params.toEmail,
    type: params.type,
    actorUid: params.actorUid,
  });

  await store.updateUserDoc(params.uid, {
    inviteStatus: result.status,
    ...(result.sent ? { inviteSentAtMs: Date.now() } : {}),
  }).catch(() => {});

  return result;
}

// ============================================================================
// Abuse Protection: Rate Limiting, Concurrency Mutex & Idempotency Cache
// ============================================================================

const inFlightUsers = new Set<string>();

interface RateEntry {
  timestamps: number[];
}

const userMinuteWindow = new Map<string, RateEntry>();
const userDayWindow = new Map<string, RateEntry>();
const ipMinuteWindow = new Map<string, RateEntry>();
const adminMinuteWindow = new Map<string, RateEntry>();

function checkRateLimit(
  store: Map<string, RateEntry>,
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = store.get(key) || { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => now - t < windowMs);
  if (entry.timestamps.length >= limit) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    store.set(key, entry);
    return { allowed: false, retryAfterSec };
  }
  entry.timestamps.push(now);
  store.set(key, entry);
  return { allowed: true, retryAfterSec: 0 };
}

interface IdempotencyEntry {
  createdAt: number;
  payload: unknown;
}

const idempotencyCache = new Map<string, IdempotencyEntry>();
const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000;

function getCachedIdempotent(cacheKey: string): unknown | null {
  const entry = idempotencyCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > IDEMPOTENCY_TTL_MS) {
    idempotencyCache.delete(cacheKey);
    return null;
  }
  return entry.payload;
}

function setCachedIdempotent(cacheKey: string, payload: unknown): void {
  if (idempotencyCache.size > 500) {
    const now = Date.now();
    for (const [k, v] of idempotencyCache.entries()) {
      if (now - v.createdAt > IDEMPOTENCY_TTL_MS) {
        idempotencyCache.delete(k);
      }
    }
  }
  idempotencyCache.set(cacheKey, { createdAt: Date.now(), payload });
}

// ============================================================================
// Firestore REST Authoritative User Quota & Plan Verification
// ============================================================================

interface FirestoreUserRecord {
  updateTime: string;
  generationsUsed: number;
  generationLimit: number;
  accountStatus: string;
  blockedReason: string;
  planStatus: string;
  planTier: string;
  planExpiresAtMs: number;
  courtesyActive: boolean;
  courtesyExpiresAtMs: number;
}

async function fetchUserQuotaFromFirestore(
  uid: string,
  idToken: string
): Promise<
  | { ok: true; record: FirestoreUserRecord }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!firebaseCfg) {
    return {
      ok: false,
      status: 503,
      code: 'FIREBASE_NOT_CONFIGURED',
      error: 'Firebase não configurado.',
    };
  }

  const url = `${restBaseUrl()}/users/${encodeURIComponent(uid)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });

  if (res.status === 404) {
    return {
      ok: false,
      status: 403,
      code: 'ACCOUNT_NOT_INITIALIZED',
      error: 'Conta de usuário ainda não inicializada. Recarregue a página antes de gerar.',
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      status: 403,
      code: 'QUOTA_VERIFICATION_FAILED',
      error: 'Não foi possível validar o saldo e o status do seu plano no servidor.',
    };
  }

  const docJson = (await res.json()) as FirestoreRestDoc;
  const f = docJson.fields || {};

  return {
    ok: true,
    record: {
      updateTime: docJson.updateTime || '',
      generationsUsed: Number(f.generationsUsed?.integerValue ?? '0'),
      generationLimit: Number(f.generationLimit?.integerValue ?? '0'),
      accountStatus: String(f.accountStatus?.stringValue || 'ativo'),
      blockedReason: String(f.blockedReason?.stringValue || ''),
      planStatus: String(f.planStatus?.stringValue || 'pendente_pagamento'),
      planTier: String(f.planTier?.stringValue || 'mensal'),
      planExpiresAtMs: Number(f.planExpiresAtMs?.integerValue ?? '0'),
      courtesyActive: Boolean(f.courtesyActive?.booleanValue),
      courtesyExpiresAtMs: Number(f.courtesyExpiresAtMs?.integerValue ?? '0'),
    },
  };
}

async function commitQuotaIncrementOnFirestore(
  uid: string,
  idToken: string,
  currentRecord: FirestoreUserRecord
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!firebaseCfg) return { ok: false, error: 'Firebase não configurado.' };

  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseCfg.projectId
  )}/databases/${encodeURIComponent(firebaseCfg.databaseId)}/documents:commit`;

  const docName = `projects/${firebaseCfg.projectId}/databases/${firebaseCfg.databaseId}/documents/users/${uid}`;

  const res = await fetch(commitUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docName,
            fields: {
              generationsUsed: { integerValue: String(currentRecord.generationsUsed + 1) },
            },
          },
          updateMask: { fieldPaths: ['generationsUsed'] },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          currentDocument: currentRecord.updateTime
            ? { updateTime: currentRecord.updateTime }
            : { exists: true },
        },
      ],
    }),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    return {
      ok: false,
      error: `Falha ao registrar consumo de crédito (${res.status}): ${bodyText.slice(0, 180)}`,
    };
  }

  return { ok: true };
}

// ============================================================================
// Authentication, RBAC Middleware & Input Validation
// ============================================================================

interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    tokenRole: string;
    idToken: string;
  };
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!firebaseCfg) {
    res.status(503).json({
      error: 'Firebase ainda não está provisionado neste ambiente.',
      code: 'FIREBASE_NOT_CONFIGURED',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Autenticação obrigatória. Faça login para continuar.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({
      error: 'Token de autenticação inválido.',
      code: 'INVALID_TOKEN',
    });
    return;
  }

  try {
    const decoded = await getAuth().verifyIdToken(idToken, hasServiceAccountCreds);
    if (!decoded.email_verified) {
      res.status(403).json({
        error: 'Confirme seu e-mail antes de utilizar os recursos da plataforma.',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }

    req.authUser = {
      uid: decoded.uid,
      email: String(decoded.email || '').toLowerCase(),
      emailVerified: Boolean(decoded.email_verified),
      tokenRole: typeof decoded.role === 'string' ? decoded.role : '',
      idToken,
    };
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha ao validar sessão.';
    res.status(401).json({
      error: `Sessão expirada ou inválida. Faça login novamente. (${message})`,
      code: 'TOKEN_VERIFICATION_FAILED',
    });
  }
}

async function verifyIsServerAdmin(authUser: {
  uid: string;
  tokenRole: string;
  idToken: string;
}): Promise<boolean> {
  // Strict RBAC: ONLY verified tokens carrying Firebase Custom Claim role === 'SUPER_ADMIN'
  if (authUser.tokenRole !== 'SUPER_ADMIN') {
    return false;
  }

  const [adminDoc, userDoc] = await Promise.all([
    fsGetDoc('admins', authUser.uid, authUser.idToken).catch(() => null),
    fsGetDoc('users', authUser.uid, authUser.idToken).catch(() => null),
  ]);

  if (userDoc && userDoc.accountStatus === 'bloqueado') return false;
  if (adminDoc && adminDoc.revoked === true) return false;
  return true;
}

async function requireAdminAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireFirebaseAuth(req, res, async () => {
    const authUser = req.authUser!;
    const adminRate = checkRateLimit(adminMinuteWindow, authUser.uid, 60, 60_000);
    if (!adminRate.allowed) {
      res.status(429).json({
        error: `Muitas requisições administrativas. Aguarde ${adminRate.retryAfterSec}s.`,
        code: 'RATE_LIMITED',
      });
      return;
    }

    try {
      const ok = await verifyIsServerAdmin(authUser);
      if (!ok) {
        res.status(403).json({
          error:
            'Acesso negado. Operação restrita a contas com privilégio SUPER_ADMIN validado no servidor.',
          code: 'SUPER_ADMIN_REQUIRED',
        });
        return;
      }
      next();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao validar permissão administrativa.';
      res.status(403).json({ error: msg, code: 'ADMIN_CHECK_FAILED' });
    }
  });
}

interface GenerateProposalBody {
  providerCompany: string;
  providerContact?: string;
  companyAbout?: string;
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
  tone: 'profissional' | 'consultivo' | 'objetivo';
}

function validateGenerateBody(
  body: unknown
): { valid: true; data: GenerateProposalBody } | { valid: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Corpo da requisição inválido.' };
  }
  const b = body as Record<string, unknown>;

  const requiredStrings: Array<[string, string]> = [
    ['providerCompany', 'Nome da empresa prestadora'],
    ['clientName', 'Nome do cliente'],
    ['serviceName', 'Nome do serviço'],
    ['serviceDescription', 'Descrição do serviço'],
    ['objective', 'Objetivo da proposta'],
    ['deadline', 'Prazo de execução'],
    ['paymentTerms', 'Condições de pagamento'],
    ['validity', 'Validade da proposta'],
  ];

  for (const [key, label] of requiredStrings) {
    if (typeof b[key] !== 'string' || (b[key] as string).trim().length === 0) {
      return { valid: false, error: `Campo obrigatório ausente: ${label}.` };
    }
  }

  if (!Array.isArray(b.deliverables) || b.deliverables.length === 0) {
    return { valid: false, error: 'Informe pelo menos um entregável na lista.' };
  }

  const cleanDeliverables = b.deliverables
    .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
    .map((d) => d.trim().slice(0, 220))
    .slice(0, 25);

  if (cleanDeliverables.length === 0) {
    return { valid: false, error: 'Informe pelo menos um entregável válido.' };
  }

  if (
    typeof b.priceBRL !== 'number' ||
    Number.isNaN(b.priceBRL) ||
    !Number.isFinite(b.priceBRL) ||
    b.priceBRL < 0 ||
    b.priceBRL > 100000000
  ) {
    return { valid: false, error: 'Valor em reais inválido.' };
  }

  const tone = b.tone;
  if (tone !== 'profissional' && tone !== 'consultivo' && tone !== 'objetivo') {
    return { valid: false, error: 'Tom de comunicação inválido.' };
  }

  return {
    valid: true,
    data: {
      providerCompany: String(b.providerCompany).trim().slice(0, 120),
      providerContact:
        typeof b.providerContact === 'string' ? b.providerContact.trim().slice(0, 200) : '',
      companyAbout:
        typeof b.companyAbout === 'string' ? b.companyAbout.trim().slice(0, 1200) : '',
      clientName: String(b.clientName).trim().slice(0, 120),
      clientCompany:
        typeof b.clientCompany === 'string' ? b.clientCompany.trim().slice(0, 120) : '',
      serviceName: String(b.serviceName).trim().slice(0, 140),
      serviceDescription: String(b.serviceDescription).trim().slice(0, 2500),
      deliverables: cleanDeliverables,
      objective: String(b.objective).trim().slice(0, 2000),
      priceBRL: b.priceBRL,
      deadline: String(b.deadline).trim().slice(0, 120),
      paymentTerms: String(b.paymentTerms).trim().slice(0, 500),
      validity: String(b.validity).trim().slice(0, 120),
      notes: typeof b.notes === 'string' ? b.notes.trim().slice(0, 1500) : '',
      tone,
    },
  };
}

function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

function clampText(text: unknown, maxLen: number): string {
  if (typeof text !== 'string') return '';
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced) + '…';
}

const TONE_GUIDE: Record<GenerateProposalBody['tone'], string> = {
  profissional:
    'Tom profissional, executivo e confiável: claro, elegante, corporativo sem ser robótico, com foco em rigor técnico e clareza contratual.',
  consultivo:
    'Tom consultivo e estratégico: empático ao desafio do cliente, didático ao explicar os benefícios da solução e orientado a parceria de negócios.',
  objetivo:
    'Tom direto, conciso e objetivo: frases enxutas, foco imediato em escopo, entregas, prazo e condições sem rodeios.',
};

function mapPlainUserToSummary(
  u: Record<string, unknown>,
  proposalCount: number
): Record<string, unknown> {
  return {
    uid: String(u.uid || u._docId || ''),
    email: String(u.email || ''),
    displayName: String(u.displayName || 'Usuário'),
    role:
      u.role === 'super_admin'
        ? 'super_admin'
        : u.role === 'admin'
        ? 'admin'
        : 'user',
    accountStatus: u.accountStatus === 'bloqueado' ? 'bloqueado' : 'ativo',
    blockedReason: String(u.blockedReason || ''),
    blockedAtMs: Number(u.blockedAtMs || 0),
    planTier: 'mensal',
    planStatus: String(u.planStatus || 'pendente_pagamento'),
    accessType: String(u.accessType || 'nenhum'),
    courtesyActive: Boolean(u.courtesyActive),
    courtesyExpiresAtMs: Number(u.courtesyExpiresAtMs || 0),
    courtesyReason: String(u.courtesyReason || ''),
    caktoSubscriptionId: String(u.caktoSubscriptionId || ''),
    caktoCustomerId: String(u.caktoCustomerId || ''),
    caktoStatus: String(u.caktoStatus || 'none'),
    planExpiresAtMs: Number(u.planExpiresAtMs || 0),
    activatedAtMs: Number(u.activatedAtMs || 0),
    lastAccessAtMs: Number(u.lastAccessAtMs || 0),
    billingProvider: String(u.billingProvider || 'cakto'),
    lastCycleId: String(u.lastCycleId || ''),
    accountActivated: Boolean(u.accountActivated),
    inviteStatus: String(u.inviteStatus || 'none'),
    inviteSentAtMs: Number(u.inviteSentAtMs || 0),
    generationsUsed: Number(u.generationsUsed || 0),
    generationLimit: Number(u.generationLimit || 50),
    proposalCount,
    createdAtMs: Number(u.createdAt || 0),
    updatedAtMs: Number(u.updatedAt || 0),
  };
}

export async function createApiApp(): Promise<express.Express> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '512kb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  // ==========================================================================
  // Public Health & Auth Session Verification (Zero Secret Exposure)
  // ==========================================================================

  app.get('/api/health', (req: Request, res: Response) => {
    const publicBase = getAppPublicUrl(req);
    res.json({
      ok: true,
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-express',
      geminiConfigured: isGeminiConfigured(),
      firebaseConfigured: Boolean(firebaseCfg),
      serviceAccountConfigured: hasServiceAccountCreds,
      emailServiceConfigured: isEmailServiceConfigured(),
      checkoutCaktoUrl: getSafeCheckoutCaktoUrl(),
      caktoWebhookConfigured: isCaktoWebhookConfigured(),
      webhookUrl: publicBase ? `${publicBase}/api/webhooks/cakto` : '/api/webhooks/cakto',
      monthlyGenerationLimit: getMonthlyGenerationLimit(),
      subscriptionPriceBRL: 97,
      model: 'gemini-4-hydrogen',
    });
  });

  const adminLoginEmailWindow = new Map<string, RateEntry>();
  const adminLoginIpWindow = new Map<string, RateEntry>();

  app.post('/api/admin/auth/login-guard', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    const b = (req.body || {}) as { action?: unknown; email?: unknown };
    const action = b.action === 'failed' ? 'failed' : 'check';
    const rawEmail = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const emailHash = rawEmail
      ? crypto.createHash('sha256').update(rawEmail).digest('hex').slice(0, 24)
      : 'anon';

    const ipKey = `adm_ip:${clientIp}`;
    const emailKey = `adm_em:${emailHash}`;
    const WINDOW_MS = 15 * 60_000;
    const MAX_IP_FAILS = 12;
    const MAX_EMAIL_FAILS = 5;

    const now = Date.now();
    const prune = (store: Map<string, RateEntry>, key: string): number[] => {
      const entry = store.get(key) || { timestamps: [] };
      const kept = entry.timestamps.filter((t) => now - t < WINDOW_MS);
      store.set(key, { timestamps: kept });
      return kept;
    };

    if (action === 'failed') {
      const ipTs = prune(adminLoginIpWindow, ipKey);
      ipTs.push(now);
      adminLoginIpWindow.set(ipKey, { timestamps: ipTs });

      if (rawEmail) {
        const emTs = prune(adminLoginEmailWindow, emailKey);
        emTs.push(now);
        adminLoginEmailWindow.set(emailKey, { timestamps: emTs });
      }
    }

    const currIp = prune(adminLoginIpWindow, ipKey);
    const currEm = rawEmail ? prune(adminLoginEmailWindow, emailKey) : [];

    if (currIp.length >= MAX_IP_FAILS || currEm.length >= MAX_EMAIL_FAILS) {
      const oldest = Math.min(
        currIp.length >= MAX_IP_FAILS ? currIp[0] ?? now : now,
        currEm.length >= MAX_EMAIL_FAILS ? currEm[0] ?? now : now
      );
      const retryAfterSec = Math.max(15, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        allowed: false,
        retryAfterSec,
        error: `Muitas tentativas de login administrativo. Aguarde ${Math.ceil(
          retryAfterSec / 60
        )} minuto(s) antes de tentar novamente.`,
        code: 'ADMIN_LOGIN_RATE_LIMITED',
      });
      return;
    }

    res.json({
      allowed: true,
      remainingAttempts: Math.max(0, MAX_EMAIL_FAILS - currEm.length),
    });
  });

  app.get(
    '/api/auth/session',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const authUser = req.authUser!;
      try {
        const [isSuperAdmin, userDoc] = await Promise.all([
          verifyIsServerAdmin(authUser),
          fsGetDoc('users', authUser.uid, authUser.idToken).catch(() => null),
        ]);
        const blocked = userDoc?.accountStatus === 'bloqueado';
        const blockedReason = String(userDoc?.blockedReason || '');
        res.json({
          authenticated: true,
          uid: authUser.uid,
          email: authUser.email,
          role: isSuperAdmin ? 'SUPER_ADMIN' : 'USER',
          isAdmin: isSuperAdmin,
          isSuperAdmin,
          customClaimRole: authUser.tokenRole || null,
          blocked,
          blockedReason,
        });
      } catch {
        res.json({
          authenticated: true,
          uid: authUser.uid,
          email: authUser.email,
          role: 'USER',
          isAdmin: false,
          isSuperAdmin: false,
          customClaimRole: authUser.tokenRole || null,
          blocked: false,
          blockedReason: '',
        });
      }
    }
  );

  // ==========================================================================
  // Protected Admin API Endpoints (Strict Server-Side RBAC)
  // ==========================================================================

  app.get(
    '/api/admin/overview',
    requireAdminAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const idToken = req.authUser!.idToken;
      try {
        const [
          usersRaw,
          metaRaw,
          caktoEventsRaw,
          billingRaw,
          creditLogsRaw,
          emailLogsRaw,
          auditLogsRaw,
          settingsDoc,
          bootstrapDoc,
        ] = await Promise.all([
          fsListCollection('users', idToken, 500),
          fsListCollection('proposalMeta', idToken, 1000),
          fsListCollection('caktoEvents', idToken, 100),
          fsListCollection('billingTransactions', idToken, 200),
          fsListCollection('creditLogs', idToken, 150),
          fsListCollection('emailLogs', idToken, 150),
          fsListCollection('adminAuditLogs', idToken, 200),
          fsGetDoc('platformSettings', 'global', idToken),
          fsGetDoc('platformSettings', 'adminBootstrap', idToken),
        ]);

        const proposalCounts = new Map<string, number>();
        for (const m of metaRaw) {
          const ownerId = String(m.ownerId || '');
          if (ownerId) {
            proposalCounts.set(ownerId, (proposalCounts.get(ownerId) || 0) + 1);
          }
        }

        const users = usersRaw
          .map((u) => {
            const uid = String(u.uid || u._docId || '');
            return mapPlainUserToSummary(u, proposalCounts.get(uid) || 0);
          })
          .sort((a, b) => Number(b.createdAtMs) - Number(a.createdAtMs));

        const now = Date.now();
        const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;

        let activeSubscribers = 0;
        let courtesyUsers = 0;
        let pendingSubscriptions = 0;
        let canceledSubscriptions = 0;
        let delinquentSubscriptions = 0;
        let newSubscriptions30d = 0;
        let totalGenerationsUsed = 0;

        let pendingActivationsCount = 0;

        for (const u of users) {
          const status = String(u.planStatus);
          const expiresAt = Number(u.planExpiresAtMs || 0);
          const isPaidActive = status === 'ativo' && (expiresAt === 0 || expiresAt > now);
          const hasCourtesy =
            Boolean(u.courtesyActive) &&
            (Number(u.courtesyExpiresAtMs || 0) === 0 || Number(u.courtesyExpiresAtMs || 0) > now);

          if (isPaidActive) activeSubscribers += 1;
          if (hasCourtesy) courtesyUsers += 1;
          if (status === 'pendente_pagamento') pendingSubscriptions += 1;
          if (!u.accountActivated) pendingActivationsCount += 1;
          if (['cancelado', 'reembolsado', 'chargeback'].includes(status)) {
            canceledSubscriptions += 1;
          }
          if (['atrasado', 'recusado', 'expirado'].includes(status)) {
            delinquentSubscriptions += 1;
          }
          if (Number(u.activatedAtMs || 0) >= thirtyDaysAgo) {
            newSubscriptions30d += 1;
          }
          totalGenerationsUsed += Number(u.generationsUsed || 0);
        }

        const caktoFailuresCount = caktoEventsRaw.filter(
          (e) => !Boolean(e.signatureValid) || !Boolean(e.processed)
        ).length;
        const emailFailuresCount = emailLogsRaw.filter(
          (em) => String(em.status || '') === 'failed'
        ).length;
        const integrationFailuresCount = caktoFailuresCount + emailFailuresCount;

        const checkoutUrlConfigured = Boolean(getSafeCheckoutCaktoUrl());
        const caktoWebhookConfigured = isCaktoWebhookConfigured();
        const caktoConnected =
          checkoutUrlConfigured && caktoWebhookConfigured && hasServiceAccountCreds;

        const hasRealPaidCakto = users.some(
          (u) => u.planStatus === 'ativo' && u.accessType === 'assinatura_cakto'
        );
        const estimatedMRR =
          caktoConnected || hasRealPaidCakto ? activeSubscribers * 97 : null;

        const publicBase = getAppPublicUrl(req);
        const webhookUrl = publicBase ? `${publicBase}/api/webhooks/cakto` : '/api/webhooks/cakto';

        res.json({
          metrics: {
            totalUsers: users.length,
            activeSubscribers,
            courtesyUsers,
            pendingSubscriptions,
            pendingActivationsCount,
            canceledSubscriptions,
            delinquentSubscriptions,
            newSubscriptions30d,
            estimatedMRR,
            mrrStatus: estimatedMRR !== null ? 'cakto_connected' : 'integration_pending',
            totalGenerationsUsed,
            integrationFailuresCount,
          },
          integrations: {
            caktoConnected,
            checkoutUrlConfigured,
            caktoWebhookConfigured,
            webhookUrl,
            serviceAccountConfigured: hasServiceAccountCreds,
            emailServiceConfigured: isEmailServiceConfigured(),
            emailProvider: isEmailServiceConfigured() ? 'Resend (HTTPS)' : 'Não configurado',
            geminiConfigured: isGeminiConfigured(),
            bootstrapCompleted: Boolean(bootstrapDoc?.completed),
            bootstrapDisabled:
              String(process.env.ADMIN_BOOTSTRAP_DISABLED || '').toLowerCase() === 'true',
          },
          settings: {
            defaultGenerationLimit: Number(
              settingsDoc?.defaultGenerationLimit ?? getMonthlyGenerationLimit()
            ),
            maintenanceNotice: String(settingsDoc?.maintenanceNotice || ''),
            allowNewRegistrations:
              settingsDoc?.allowNewRegistrations !== undefined
                ? Boolean(settingsDoc.allowNewRegistrations)
                : true,
            caktoProductId: String(settingsDoc?.caktoProductId || ''),
            caktoOfferId: String(settingsDoc?.caktoOfferId || ''),
          },
          users,
          caktoEvents: caktoEventsRaw
            .map((e) => ({
              id: String(e.id || e._docId || ''),
              eventType: String(e.eventType || ''),
              caktoSubscriptionId: String(e.caktoSubscriptionId || ''),
              caktoTransactionId: String(e.caktoTransactionId || ''),
              caktoProductId: String(e.caktoProductId || ''),
              caktoOfferId: String(e.caktoOfferId || ''),
              currency: String(e.currency || 'BRL'),
              customerEmail: String(e.customerEmail || ''),
              cycleId: String(e.cycleId || ''),
              amountBRL: Number(e.amountBRL || 0),
              signatureValid: Boolean(e.signatureValid),
              processed: Boolean(e.processed),
              idempotentDuplicate: Boolean(e.idempotentDuplicate),
              status: String(e.status || ''),
              errorMessage: String(e.errorMessage || ''),
              rawPayloadJson: String(e.rawPayloadJson || ''),
              receivedAtMs: Number(e.receivedAt || 0),
            }))
            .sort((a, b) => b.receivedAtMs - a.receivedAtMs),
          billingTransactions: billingRaw
            .map((t) => ({
              id: String(t.id || t._docId || ''),
              uid: String(t.uid || ''),
              customerEmail: String(t.customerEmail || ''),
              caktoSubscriptionId: String(t.caktoSubscriptionId || ''),
              cycleId: String(t.cycleId || ''),
              eventType: String(t.eventType || ''),
              amountBRL: Number(t.amountBRL || 0),
              status: String(t.status || ''),
              periodStartMs: Number(t.periodStartMs || 0),
              periodEndMs: Number(t.periodEndMs || 0),
              createdAtMs: Number(t.createdAt || 0),
            }))
            .sort((a, b) => b.createdAtMs - a.createdAtMs),
          creditLogs: creditLogsRaw
            .map((c) => ({
              id: String(c.id || c._docId || ''),
              uid: String(c.uid || ''),
              targetEmail: String(c.targetEmail || ''),
              actionType: String(c.actionType || ''),
              delta: Number(c.delta || 0),
              previousLimit: Number(c.previousLimit || 0),
              newLimit: Number(c.newLimit || 0),
              reason: String(c.reason || ''),
              actorUid: String(c.actorUid || ''),
              actorEmail: String(c.actorEmail || ''),
              createdAtMs: Number(c.createdAt || 0),
            }))
            .sort((a, b) => b.createdAtMs - a.createdAtMs),
          emailLogs: emailLogsRaw
            .map((em) => ({
              id: String(em.id || em._docId || ''),
              uid: String(em.uid || ''),
              toEmail: String(em.toEmail || ''),
              type: String(em.type || ''),
              provider: String(em.provider || ''),
              status: (em.status as 'sent' | 'failed' | 'unconfigured') || 'unconfigured',
              errorMessage: String(em.errorMessage || ''),
              actorUid: String(em.actorUid || ''),
              createdAtMs: Number(em.createdAt || 0),
            }))
            .sort((a, b) => b.createdAtMs - a.createdAtMs),
          auditLogs: auditLogsRaw
            .map((a) => ({
              id: String(a.id || a._docId || ''),
              action: String(a.action || ''),
              actorUid: String(a.actorUid || ''),
              actorEmail: String(a.actorEmail || ''),
              targetUid: String(a.targetUid || ''),
              targetEmail: String(a.targetEmail || ''),
              reason: String(a.reason || ''),
              details: String(a.details || ''),
              createdAtMs: Number(a.createdAt || 0),
            }))
            .sort((a, b) => b.createdAtMs - a.createdAtMs),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao carregar visão administrativa.';
        res.status(500).json({ error: msg, code: 'ADMIN_OVERVIEW_ERROR' });
      }
    }
  );

  app.get(
    '/api/admin/users/:uid',
    requireAdminAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const targetUid = String(req.params.uid || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
        res.status(400).json({ error: 'Identificador de usuário inválido.' });
        return;
      }
      const idToken = req.authUser!.idToken;
      try {
        const [userDoc, metaAll, billingAll, creditAll, emailAll, auditAll] = await Promise.all([
          fsGetDoc('users', targetUid, idToken),
          fsListCollection('proposalMeta', idToken, 500),
          fsListCollection('billingTransactions', idToken, 200),
          fsListCollection('creditLogs', idToken, 200),
          fsListCollection('emailLogs', idToken, 200),
          fsListCollection('adminAuditLogs', idToken, 200),
        ]);

        if (!userDoc) {
          res.status(404).json({ error: 'Usuário não encontrado.' });
          return;
        }

        // Strict privacy: ONLY minimal metadata from proposalMeta (NO commercial contents!)
        const userMeta = metaAll
          .filter((m) => String(m.ownerId) === targetUid)
          .map((m) => ({
            id: String(m.id || m._docId || ''),
            ownerId: String(m.ownerId || ''),
            status: String(m.status || 'rascunho'),
            aiGenerated: Boolean(m.aiGenerated),
            aiModel: String(m.aiModel || ''),
            createdAtMs: Number(m.createdAt || 0),
            updatedAtMs: Number(m.updatedAt || 0),
          }))
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);

        res.json({
          user: mapPlainUserToSummary(userDoc, userMeta.length),
          proposalCount: userMeta.length,
          proposalMeta: userMeta,
          billingTransactions: billingAll
            .filter((t) => String(t.uid) === targetUid)
            .map((t) => ({
              id: String(t.id || t._docId || ''),
              uid: String(t.uid || ''),
              customerEmail: String(t.customerEmail || ''),
              caktoSubscriptionId: String(t.caktoSubscriptionId || ''),
              cycleId: String(t.cycleId || ''),
              eventType: String(t.eventType || ''),
              amountBRL: Number(t.amountBRL || 0),
              status: String(t.status || ''),
              periodStartMs: Number(t.periodStartMs || 0),
              periodEndMs: Number(t.periodEndMs || 0),
              createdAtMs: Number(t.createdAt || 0),
            }))
            .sort((a, b) => b.createdAtMs - a.createdAtMs),
          creditLogs: creditAll
            .filter((c) => String(c.uid) === targetUid)
            .map((c) => ({
              id: String(c.id || c._docId || ''),
              uid: String(c.uid || ''),
              targetEmail: String(c.targetEmail || ''),
              actionType: String(c.actionType || ''),
              delta: Number(c.delta || 0),
              previousLimit: Number(c.previousLimit || 0),
              newLimit: Number(c.newLimit || 0),
              reason: String(c.reason || ''),
              actorUid: String(c.actorUid || ''),
              actorEmail: String(c.actorEmail || ''),
              createdAtMs: Number(c.createdAt || 0),
            }))
            .sort((a, b) => b.createdAtMs - a.createdAtMs),
          emailLogs: emailAll
            .filter(
              (em) =>
                String(em.uid) === targetUid ||
                String(em.toEmail).toLowerCase() === String(userDoc.email || '').toLowerCase()
            )
            .map((em) => ({
              id: String(em.id || em._docId || ''),
              uid: String(em.uid || ''),
              toEmail: String(em.toEmail || ''),
              type: String(em.type || ''),
              provider: String(em.provider || ''),
              status: (em.status as 'sent' | 'failed' | 'unconfigured') || 'unconfigured',
              errorMessage: String(em.errorMessage || ''),
              actorUid: String(em.actorUid || ''),
              createdAtMs: Number(em.createdAt || 0),
            }))
            .sort((a, b) => b.createdAtMs - a.createdAtMs),
          auditLogs: auditAll
            .filter((a) => String(a.targetUid) === targetUid)
            .map((a) => ({
              id: String(a.id || a._docId || ''),
              action: String(a.action || ''),
              actorUid: String(a.actorUid || ''),
              actorEmail: String(a.actorEmail || ''),
              targetUid: String(a.targetUid || ''),
              targetEmail: String(a.targetEmail || ''),
              reason: String(a.reason || ''),
              details: String(a.details || ''),
              createdAtMs: Number(a.createdAt || 0),
            }))
            .sort((a, b) => b.createdAtMs - a.createdAtMs),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao consultar detalhes do cliente.';
        res.status(500).json({ error: msg });
      }
    }
  );

  app.post(
    '/api/admin/users/:uid/block',
    requireAdminAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const targetUid = String(req.params.uid || '').trim();
      const actor = req.authUser!;
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
        res.status(400).json({ error: 'UID inválido.' });
        return;
      }
      if (targetUid === actor.uid) {
        res.status(400).json({ error: 'Um administrador não pode bloquear a própria conta.' });
        return;
      }

      const body = (req.body || {}) as { blocked?: unknown; reason?: unknown };
      const blocked = Boolean(body.blocked);
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';
      if (blocked && reason.length < 3) {
        res.status(400).json({ error: 'Informe o motivo do bloqueio (mínimo 3 caracteres).' });
        return;
      }

      try {
        const target = await fsGetDoc('users', targetUid, actor.idToken);
        if (!target) {
          res.status(404).json({ error: 'Usuário não encontrado.' });
          return;
        }

        const nextStatus = blocked ? 'bloqueado' : 'ativo';
        await fsWriteDoc(
          'update',
          'users',
          targetUid,
          {
            accountStatus: nextStatus,
            blockedReason: blocked ? reason : '',
            blockedAtMs: blocked ? Date.now() : 0,
            blockedBy: blocked ? actor.uid : '',
          },
          ['updatedAt'],
          actor.idToken
        );

        if (blocked && hasServiceAccountCreds) {
          try {
            await getAuth().revokeRefreshTokens(targetUid);
          } catch {
            // Non-fatal if IAM Auth revoke unavailable
          }
        }

        await writeAuditLog(
          {
            action: blocked ? 'USER_BLOCKED' : 'USER_UNBLOCKED',
            actorUid: actor.uid,
            actorEmail: actor.email,
            targetUid,
            targetEmail: String(target.email || ''),
            reason: reason || 'Desbloqueio administrativo',
            details: blocked
              ? `Conta ${target.email} bloqueada. Motivo: ${reason}`
              : `Conta ${target.email} desbloqueada.`,
          },
          actor.idToken
        );

        res.json({ ok: true, accountStatus: nextStatus });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao atualizar bloqueio da conta.',
        });
      }
    }
  );

  app.post(
    '/api/admin/users/:uid/credits',
    requireAdminAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const targetUid = String(req.params.uid || '').trim();
      const actor = req.authUser!;
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
        res.status(400).json({ error: 'UID inválido.' });
        return;
      }

      const body = (req.body || {}) as { amount?: unknown; reason?: unknown };
      const amount = Math.round(Number(body.amount));
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';
      if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 5000) {
        res.status(400).json({ error: 'Quantidade de créditos inválida (1 a 5000).' });
        return;
      }
      if (reason.length < 3) {
        res.status(400).json({ error: 'Informe a justificativa da concessão de créditos.' });
        return;
      }

      try {
        const target = await fsGetDoc('users', targetUid, actor.idToken);
        if (!target) {
          res.status(404).json({ error: 'Usuário não encontrado.' });
          return;
        }

        const prevLimit = Number(target.generationLimit || 50);
        const newLimit = Math.max(0, Math.min(100000, prevLimit + amount));

        await fsWriteDoc(
          'update',
          'users',
          targetUid,
          { generationLimit: newLimit },
          ['updatedAt'],
          actor.idToken
        );

        const creditLogId = makeLogId('cred');
        await fsWriteDoc(
          'create',
          'creditLogs',
          creditLogId,
          {
            id: creditLogId,
            uid: targetUid,
            targetEmail: String(target.email || ''),
            actionType: 'manual_grant',
            delta: newLimit - prevLimit,
            previousLimit: prevLimit,
            newLimit,
            reason,
            actorUid: actor.uid,
            actorEmail: actor.email,
          },
          ['createdAt'],
          actor.idToken
        );

        await writeAuditLog(
          {
            action: 'CREDITS_GRANTED',
            actorUid: actor.uid,
            actorEmail: actor.email,
            targetUid,
            targetEmail: String(target.email || ''),
            reason,
            details: `Limite ajustado de ${prevLimit} para ${newLimit} (delta ${amount >= 0 ? '+' : ''}${amount}).`,
          },
          actor.idToken
        );

        res.json({ ok: true, newLimit });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao conceder créditos.',
        });
      }
    }
  );

  // Courtesy access: NEVER modifies Cakto financial status (planStatus / caktoStatus)
  app.post(
    '/api/admin/users/:uid/courtesy',
    requireAdminAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const targetUid = String(req.params.uid || '').trim();
      const actor = req.authUser!;
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
        res.status(400).json({ error: 'UID inválido.' });
        return;
      }

      const body = (req.body || {}) as {
        action?: unknown;
        durationDays?: unknown;
        generationLimit?: unknown;
        reason?: unknown;
      };
      const action = body.action === 'revoke' ? 'revoke' : body.action === 'grant' ? 'grant' : null;
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';
      if (!action) {
        res.status(400).json({ error: 'Ação inválida (use grant ou revoke).' });
        return;
      }
      if (reason.length < 3) {
        res.status(400).json({ error: 'Informe o motivo para cortesia/revogação.' });
        return;
      }

      try {
        const target = await fsGetDoc('users', targetUid, actor.idToken);
        if (!target) {
          res.status(404).json({ error: 'Usuário não encontrado.' });
          return;
        }

        const hasPaidCakto =
          target.planStatus === 'ativo' && target.caktoStatus === 'active';

        if (action === 'grant') {
          const days = Math.max(1, Math.min(365, Math.round(Number(body.durationDays || 7))));
          const courtesyExpiresAtMs = Date.now() + days * 24 * 60 * 60 * 1000;
          const prevLimit = Number(target.generationLimit || 50);
          const nextLimit =
            body.generationLimit !== undefined
              ? Math.max(1, Math.min(5000, Math.round(Number(body.generationLimit))))
              : prevLimit;

          // Explicitly preserve planStatus & caktoStatus so local courtesy NEVER overwrites billing truth
          await fsWriteDoc(
            'update',
            'users',
            targetUid,
            {
              accessType: hasPaidCakto ? 'assinatura_cakto' : 'cortesia_teste',
              courtesyActive: true,
              courtesyExpiresAtMs,
              courtesyReason: reason,
              generationLimit: nextLimit,
            },
            ['updatedAt'],
            actor.idToken
          );

          if (nextLimit !== prevLimit) {
            const cLogId = makeLogId('cred');
            await fsWriteDoc(
              'create',
              'creditLogs',
              cLogId,
              {
                id: cLogId,
                uid: targetUid,
                targetEmail: String(target.email || ''),
                actionType: 'courtesy_grant',
                delta: nextLimit - prevLimit,
                previousLimit: prevLimit,
                newLimit: nextLimit,
                reason: `Cortesia (${days}d): ${reason}`,
                actorUid: actor.uid,
                actorEmail: actor.email,
              },
              ['createdAt'],
              actor.idToken
            );
          }

          await writeAuditLog(
            {
              action: 'COURTESY_GRANTED',
              actorUid: actor.uid,
              actorEmail: actor.email,
              targetUid,
              targetEmail: String(target.email || ''),
              reason,
              details: `Acesso cortesia de teste ativado por ${days} dias (status financeiro Cakto preservado: ${target.planStatus}).`,
            },
            actor.idToken
          );

          res.json({ ok: true, courtesyActive: true });
          return;
        }

        await fsWriteDoc(
          'update',
          'users',
          targetUid,
          {
            accessType: hasPaidCakto ? 'assinatura_cakto' : 'nenhum',
            courtesyActive: false,
            courtesyExpiresAtMs: 0,
            courtesyReason: '',
          },
          ['updatedAt'],
          actor.idToken
        );

        await writeAuditLog(
          {
            action: 'COURTESY_REVOKED',
            actorUid: actor.uid,
            actorEmail: actor.email,
            targetUid,
            targetEmail: String(target.email || ''),
            reason,
            details: `Acesso cortesia de teste revogado para ${target.email}.`,
          },
          actor.idToken
        );

        res.json({ ok: true, courtesyActive: false });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao atualizar acesso cortesia.',
        });
      }
    }
  );

  app.post(
    '/api/admin/users/:uid/resend-invite',
    requireAdminAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const targetUid = String(req.params.uid || '').trim();
      const actor = req.authUser!;
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
        res.status(400).json({ error: 'UID inválido.' });
        return;
      }

      try {
        const target = await fsGetDoc('users', targetUid, actor.idToken);
        if (!target) {
          res.status(404).json({ error: 'Usuário não encontrado.' });
          return;
        }

        const result = await sendActivationInviteEmail({
          uid: targetUid,
          toEmail: String(target.email || ''),
          displayName: String(target.displayName || 'Cliente'),
          type: 'activation_invite',
          actorUid: actor.uid,
          appUrl: getAppPublicUrl(req),
          idToken: actor.idToken,
        });

        await writeAuditLog(
          {
            action: 'INVITE_EMAIL_ATTEMPT',
            actorUid: actor.uid,
            actorEmail: actor.email,
            targetUid,
            targetEmail: String(target.email || ''),
            reason: 'Reenvio manual de convite de ativação',
            details: `Status do envio: ${result.status} — ${result.message}`,
          },
          actor.idToken
        );

        if (!result.sent) {
          res.status(result.status === 'unconfigured' ? 503 : 502).json({
            ok: false,
            sent: false,
            status: result.status,
            error: result.message,
          });
          return;
        }

        res.json({
          ok: true,
          sent: true,
          status: result.status,
          message: result.message,
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao reenviar convite.',
        });
      }
    }
  );

  app.post(
    '/api/admin/settings',
    requireAdminAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const actor = req.authUser!;
      const b = (req.body || {}) as Record<string, unknown>;
      const defaultGenerationLimit = Math.max(
        1,
        Math.min(10000, Math.round(Number(b.defaultGenerationLimit || 50)))
      );
      const maintenanceNotice =
        typeof b.maintenanceNotice === 'string' ? b.maintenanceNotice.trim().slice(0, 300) : '';
      const allowNewRegistrations = Boolean(b.allowNewRegistrations ?? true);
      const caktoProductId =
        typeof b.caktoProductId === 'string' ? b.caktoProductId.trim().slice(0, 120) : '';
      const caktoOfferId =
        typeof b.caktoOfferId === 'string' ? b.caktoOfferId.trim().slice(0, 120) : '';

      try {
        await fsWriteDoc(
          'upsert',
          'platformSettings',
          'global',
          {
            defaultGenerationLimit,
            maintenanceNotice,
            allowNewRegistrations,
            caktoProductId,
            caktoOfferId,
          },
          ['updatedAt'],
          actor.idToken
        );

        await writeAuditLog(
          {
            action: 'PLATFORM_SETTINGS_UPDATED',
            actorUid: actor.uid,
            actorEmail: actor.email,
            details: `Franquia padrão=${defaultGenerationLimit}, cadastros=${allowNewRegistrations}, Cakto product=${caktoProductId || '-'}`,
          },
          actor.idToken
        );

        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao salvar configurações.',
        });
      }
    }
  );

  app.post(
    '/api/admin/cakto/diagnostics',
    requireAdminAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const actor = req.authUser!;
      try {
        const events = await fsListCollection('caktoEvents', actor.idToken, 100);
        const sorted = events.sort((a, b) => Number(b.receivedAt || 0) - Number(a.receivedAt || 0));
        const failedCount = sorted.filter((e) => !e.signatureValid || !e.processed).length;
        const lastStatus = sorted[0]
          ? `${sorted[0].eventType} (${sorted[0].status})`
          : 'Nenhum evento recebido';

        await writeAuditLog(
          {
            action: 'CAKTO_DIAGNOSTICS_CHECKED',
            actorUid: actor.uid,
            actorEmail: actor.email,
            details: `Verificação Cakto: checkout=${Boolean(getSafeCheckoutCaktoUrl())}, webhookSecret=${isCaktoWebhookConfigured()}, serviceAccount=${hasServiceAccountCreds}, eventos=${sorted.length}`,
          },
          actor.idToken
        );

        const publicBase = getAppPublicUrl(req);
        res.json({
          ok: true,
          checkedAtMs: Date.now(),
          webhookUrl: publicBase ? `${publicBase}/api/webhooks/cakto` : '/api/webhooks/cakto',
          checkoutUrlConfigured: Boolean(getSafeCheckoutCaktoUrl()),
          caktoWebhookConfigured: isCaktoWebhookConfigured(),
          serviceAccountConfigured: hasServiceAccountCreds,
          emailServiceConfigured: isEmailServiceConfigured(),
          totalEventsReceived: sorted.length,
          failedEventsCount: failedCount,
          lastEventStatus: lastStatus,
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao consultar diagnósticos Cakto.',
        });
      }
    }
  );

  app.post(
    '/api/admin/cakto/events/:eventId/reprocess',
    requireAdminAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const actor = req.authUser!;
      const eventId = String(req.params.eventId || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(eventId)) {
        res.status(400).json({ error: 'Identificador de evento inválido.' });
        return;
      }

      const adminDb = getAdminFirestoreIfConfigured();
      if (!adminDb || !hasServiceAccountCreds) {
        res.status(503).json({
          error:
            'FIREBASE_SERVICE_ACCOUNT_JSON não configurado no servidor para reprocessar eventos Cakto.',
          code: 'SERVICE_ACCOUNT_REQUIRED',
        });
        return;
      }

      try {
        const eventDoc = await adminDb.collection('caktoEvents').doc(eventId).get();
        if (!eventDoc.exists) {
          res.status(404).json({ error: 'Evento Cakto não encontrado.' });
          return;
        }
        const evData = eventDoc.data() || {};
        if (!evData.signatureValid) {
          res.status(400).json({
            error: 'Não é permitido reprocessar evento com assinatura criptográfica inválida.',
          });
          return;
        }
        const rawPayloadStr = String(evData.rawPayloadJson || '').trim();
        if (!rawPayloadStr) {
          res.status(400).json({
            error: 'Payload original sanitizado indisponível neste evento para reprocessamento.',
          });
          return;
        }

        let parsedPayload: unknown;
        try {
          parsedPayload = JSON.parse(rawPayloadStr);
        } catch {
          res.status(400).json({ error: 'Payload armazenado corrompido.' });
          return;
        }

        const settingsSnap = await adminDb.collection('platformSettings').doc('global').get();
        const settingsData = settingsSnap.exists ? settingsSnap.data() || {} : {};
        const expectedProductId =
          process.env.CAKTO_PRODUCT_ID?.trim() || String(settingsData.caktoProductId || '').trim();
        const expectedOfferId =
          process.env.CAKTO_OFFER_ID?.trim() || String(settingsData.caktoOfferId || '').trim();

        const store = createFirestoreCaktoStore({
          adminDb,
          hasServiceAccount: hasServiceAccountCreds,
          monthlyGenerationLimit: Number(
            settingsData.defaultGenerationLimit ?? getMonthlyGenerationLimit()
          ),
          expectedAmountBRL: Number(process.env.CAKTO_EXPECTED_AMOUNT_BRL || 97),
          expectedProductId,
          expectedOfferId,
          appUrl: getAppPublicUrl(req),
          resendApiKey: process.env.RESEND_API_KEY?.trim() || '',
          emailFrom: process.env.EMAIL_FROM?.trim() || '',
        });

        const outcome = await processCaktoWebhookEvent({
          payload: parsedPayload,
          store,
          forceReprocess: true,
          actorUid: actor.uid,
        });

        await writeAuditLog(
          {
            action: 'CAKTO_EVENT_REPROCESSED',
            actorUid: actor.uid,
            actorEmail: actor.email,
            targetEmail: String(evData.customerEmail || ''),
            details: `Reprocessamento manual do evento ${eventId}: HTTP ${outcome.httpStatus}`,
          },
          actor.idToken
        );

        res.status(outcome.httpStatus).json({
          ...outcome.body,
          reprocessedEventId: eventId,
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao reprocessar evento Cakto.',
        });
      }
    }
  );

  app.post(
    '/api/admin/cakto/reconcile',
    requireAdminAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const actor = req.authUser!;
      const adminDb = getAdminFirestoreIfConfigured();
      if (!adminDb || !hasServiceAccountCreds) {
        res.status(503).json({
          error:
            'FIREBASE_SERVICE_ACCOUNT_JSON não configurado no servidor para executar reconciliação.',
          code: 'SERVICE_ACCOUNT_REQUIRED',
        });
        return;
      }

      try {
        const nowMs = Date.now();
        const [usersSnap, eventsSnap, settingsSnap] = await Promise.all([
          adminDb.collection('users').limit(500).get(),
          adminDb.collection('caktoEvents').limit(200).get(),
          adminDb.collection('platformSettings').doc('global').get(),
        ]);

        const settingsData = settingsSnap.exists ? settingsSnap.data() || {} : {};
        const expectedProductId =
          process.env.CAKTO_PRODUCT_ID?.trim() || String(settingsData.caktoProductId || '').trim();
        const expectedOfferId =
          process.env.CAKTO_OFFER_ID?.trim() || String(settingsData.caktoOfferId || '').trim();

        const mismatchesFound: Array<{
          uid?: string;
          email: string;
          issue: string;
          actionTaken: string;
        }> = [];
        let expiredDowngradedCount = 0;
        let reprocessedCount = 0;

        // 1. Reconcile expired paid cycles (including canceled subscriptions whose paid cycle has ended)
        for (const uDoc of usersSnap.docs) {
          const u = uDoc.data() || {};
          const planStatus = String(u.planStatus || 'pendente_pagamento');
          const planExpiresAtMs = Number(u.planExpiresAtMs || 0);
          if (
            (planStatus === 'ativo' || planStatus === 'cancelado') &&
            planExpiresAtMs > 0 &&
            planExpiresAtMs <= nowMs
          ) {
            await uDoc.ref.update({
              planStatus: 'expirado',
              updatedAt: FieldValue.serverTimestamp(),
            });
            expiredDowngradedCount += 1;
            mismatchesFound.push({
              uid: uDoc.id,
              email: String(u.email || ''),
              issue: `Assinatura ${planStatus} com ciclo vencido`,
              actionTaken: 'Atualizada para expirado (propostas preservadas)',
            });
          }
        }

        // 2. Reconcile unprocessed valid events if rawPayloadJson is stored
        const store = createFirestoreCaktoStore({
          adminDb,
          hasServiceAccount: hasServiceAccountCreds,
          monthlyGenerationLimit: Number(
            settingsData.defaultGenerationLimit ?? getMonthlyGenerationLimit()
          ),
          expectedAmountBRL: Number(process.env.CAKTO_EXPECTED_AMOUNT_BRL || 97),
          expectedProductId,
          expectedOfferId,
          appUrl: getAppPublicUrl(req),
          resendApiKey: process.env.RESEND_API_KEY?.trim() || '',
          emailFrom: process.env.EMAIL_FROM?.trim() || '',
        });

        for (const evDoc of eventsSnap.docs) {
          const ev = evDoc.data() || {};
          if (
            ev.signatureValid === true &&
            ev.processed === false &&
            typeof ev.rawPayloadJson === 'string' &&
            ev.rawPayloadJson.trim().startsWith('{') &&
            ['processing_error', 'subscriber_not_found'].includes(String(ev.status || ''))
          ) {
            try {
              const payload = JSON.parse(String(ev.rawPayloadJson));
              const out = await processCaktoWebhookEvent({
                payload,
                store,
                forceReprocess: true,
                actorUid: actor.uid,
              });
              if (out.httpStatus === 200) {
                reprocessedCount += 1;
                mismatchesFound.push({
                  email: String(ev.customerEmail || ''),
                  issue: `Evento ${ev.eventType} estava pendente (${ev.status})`,
                  actionTaken: 'Reprocessado com sucesso',
                });
              }
            } catch {
              // Keep as pending
            }
          }
        }

        // 3. Optional Cakto API live check when OAuth credentials exist
        const caktoClientId = process.env.CAKTO_CLIENT_ID?.trim() || '';
        const caktoClientSecret = process.env.CAKTO_CLIENT_SECRET?.trim() || '';
        const caktoApiConfigured = Boolean(caktoClientId && caktoClientSecret);
        let caktoApiStatus =
          'Credenciais Cakto API (CAKTO_CLIENT_ID / CAKTO_CLIENT_SECRET) ausentes; reconciliação local concluída.';

        if (caktoApiConfigured) {
          try {
            const tokenRes = await fetch('https://api.cakto.com.br/public_api/token/', {
              method: 'POST',
              signal: AbortSignal.timeout(6000),
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({
                client_id: caktoClientId,
                client_secret: caktoClientSecret,
              }),
            });
            if (tokenRes.ok) {
              const tokenJson = (await tokenRes.json()) as { access_token?: string };
              caktoApiStatus = tokenJson.access_token
                ? 'Conectado à API Cakto com sucesso.'
                : 'Resposta da API Cakto sem access_token.';
            } else {
              caktoApiStatus = `API Cakto retornou HTTP ${tokenRes.status}.`;
            }
          } catch (err) {
            caktoApiStatus = `Falha ao consultar API Cakto: ${
              err instanceof Error ? err.message : 'erro de rede'
            }`;
          }
        }

        const summary = `Varredura em ${usersSnap.size} contas e ${eventsSnap.size} eventos: ${expiredDowngradedCount} ciclo(s) vencido(s) expirado(s) e ${reprocessedCount} evento(s) reprocessado(s).`;

        await writeAuditLog(
          {
            action: 'CAKTO_RECONCILIATION_RUN',
            actorUid: actor.uid,
            actorEmail: actor.email,
            details: `${summary} ${caktoApiStatus}`,
          },
          actor.idToken
        );

        res.json({
          ok: true,
          checkedAtMs: nowMs,
          caktoApiConfigured,
          caktoApiStatus,
          totalEventsScanned: eventsSnap.size,
          totalUsersScanned: usersSnap.size,
          reprocessedCount,
          expiredDowngradedCount,
          mismatchesFound,
          summary,
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao executar reconciliação.',
        });
      }
    }
  );

  // ==========================================================================
  // Public Single-Use Account Activation & Privacy-Safe Payment Status
  // ==========================================================================

  app.get('/api/auth/activation-status', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    const ipCheck = checkRateLimit(ipMinuteWindow, `act_status:${clientIp}`, 30, 60_000);
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
      res.status(429).json({
        valid: false,
        reason: 'rate_limited',
        message: `Muitas verificações. Aguarde ${ipCheck.retryAfterSec}s.`,
      });
      return;
    }

    const token = String(req.query.token || '').trim();
    if (!/^[a-fA-F0-9]{32,128}$/.test(token)) {
      res.status(400).json({
        valid: false,
        reason: 'invalid',
        message: 'Link de ativação inválido ou incompleto.',
      });
      return;
    }

    const adminDb = getAdminFirestoreIfConfigured();
    if (!adminDb || !hasServiceAccountCreds) {
      res.status(503).json({
        valid: false,
        reason: 'unconfigured',
        message: 'Servidor em configuração para validação de links de ativação.',
      });
      return;
    }

    try {
      const tokenHash = hashActivationToken(token);
      const tokenSnap = await adminDb.collection('activationTokens').doc(tokenHash).get();
      if (!tokenSnap.exists) {
        res.status(404).json({
          valid: false,
          reason: 'invalid',
          message: 'Link de ativação inválido ou não encontrado.',
        });
        return;
      }

      const data = tokenSnap.data() || {};
      if (data.used === true) {
        res.status(410).json({
          valid: false,
          reason: 'used',
          message: 'Este link de ativação já foi utilizado ou substituído. Faça login com sua senha ou use "Esqueci minha senha".',
        });
        return;
      }

      const expiresAtMs = Number(data.expiresAtMs || 0);
      if (expiresAtMs <= Date.now()) {
        res.status(410).json({
          valid: false,
          reason: 'expired',
          message: 'Este link de ativação expirou (prazo de 24h). Solicite um reenvio ao suporte ou use "Esqueci minha senha".',
        });
        return;
      }

      const email = String(data.email || '');
      const [localPart, domainPart] = email.split('@');
      const maskedLocal =
        localPart && localPart.length > 2
          ? `${localPart[0]}***${localPart[localPart.length - 1]}`
          : `${localPart?.[0] || '*'}***`;
      const maskedEmail = domainPart ? `${maskedLocal}@${domainPart}` : '***';

      res.json({
        valid: true,
        maskedEmail,
        expiresAtMs,
      });
    } catch {
      res.status(500).json({
        valid: false,
        reason: 'error',
        message: 'Erro ao validar o link de ativação.',
      });
    }
  });

  app.post('/api/auth/complete-activation', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    const ipCheck = checkRateLimit(ipMinuteWindow, `act_complete:${clientIp}`, 15, 60_000);
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
      res.status(429).json({
        error: `Muitas tentativas. Aguarde ${ipCheck.retryAfterSec}s.`,
        code: 'RATE_LIMITED',
      });
      return;
    }

    const body = (req.body || {}) as {
      token?: unknown;
      password?: unknown;
      confirmPassword?: unknown;
    };
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    if (!/^[a-fA-F0-9]{32,128}$/.test(token)) {
      res.status(400).json({ error: 'Token de ativação inválido.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 8 e 128 caracteres.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'As senhas informadas não coincidem.' });
      return;
    }

    const adminDb = getAdminFirestoreIfConfigured();
    if (!adminDb || !hasServiceAccountCreds) {
      res.status(503).json({
        error: 'FIREBASE_SERVICE_ACCOUNT_JSON não configurado para concluir ativação.',
      });
      return;
    }

    const tokenHash = hashActivationToken(token);
    const tokenRef = adminDb.collection('activationTokens').doc(tokenHash);

    let claimedUid = '';
    let claimedEmail = '';

    try {
      const nowMs = Date.now();
      await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(tokenRef);
        if (!snap.exists) {
          throw new Error('TOKEN_NOT_FOUND');
        }
        const data = snap.data() || {};
        if (data.used === true) {
          throw new Error('TOKEN_ALREADY_USED');
        }
        if (Number(data.expiresAtMs || 0) <= nowMs) {
          throw new Error('TOKEN_EXPIRED');
        }
        claimedUid = String(data.uid || '');
        claimedEmail = String(data.email || '');
        if (!claimedUid || !claimedEmail) {
          throw new Error('TOKEN_INVALID_PAYLOAD');
        }
        tx.update(tokenRef, {
          used: true,
          usedAtMs: nowMs,
        });
      });

      try {
        await getAuth().updateUser(claimedUid, {
          password,
          emailVerified: true,
        });
        await getAuth().revokeRefreshTokens(claimedUid).catch(() => {});
      } catch (authErr) {
        // Restore token usability if Firebase Auth password update failed transiently
        await tokenRef.update({ used: false, usedAtMs: 0 }).catch(() => {});
        throw authErr;
      }

      await adminDb
        .collection('users')
        .doc(claimedUid)
        .set(
          {
            accountActivated: true,
            inviteStatus: 'activated',
            lastAccessAtMs: Date.now(),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

      await adminDb
        .collection('adminAuditLogs')
        .doc(makeServerId('audit'))
        .set({
          id: makeServerId('audit'),
          action: 'ACCOUNT_ACTIVATED_BY_BUYER',
          actorUid: claimedUid,
          actorEmail: claimedEmail,
          targetUid: claimedUid,
          targetEmail: claimedEmail,
          reason: 'Definição de senha pelo comprador via link de uso único',
          details: `Conta ${claimedEmail} ativada e senha definida com sucesso.`,
          createdAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});

      res.json({ ok: true, email: claimedEmail });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'TOKEN_NOT_FOUND' || code === 'TOKEN_INVALID_PAYLOAD') {
        res.status(404).json({ error: 'Link de ativação inválido ou não encontrado.' });
        return;
      }
      if (code === 'TOKEN_ALREADY_USED') {
        res.status(410).json({ error: 'Este link de ativação já foi utilizado.' });
        return;
      }
      if (code === 'TOKEN_EXPIRED') {
        res.status(410).json({ error: 'Este link de ativação expirou. Solicite um novo envio.' });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Falha ao definir senha de acesso.',
      });
    }
  });

  app.post('/api/public/payment-status', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    const ipCheck = checkRateLimit(ipMinuteWindow, `pay_status:${clientIp}`, 12, 60_000);
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
      res.status(429).json({
        error: `Muitas consultas em sequência. Aguarde ${ipCheck.retryAfterSec}s.`,
      });
      return;
    }

    const email = String((req.body as { email?: unknown })?.email || '')
      .trim()
      .toLowerCase();
    if (!email || !email.includes('@') || email.length > 160) {
      res.status(400).json({ error: 'Informe um e-mail válido utilizado no checkout.' });
      return;
    }

    const adminDb = getAdminFirestoreIfConfigured();
    if (!adminDb || !hasServiceAccountCreds) {
      res.json({
        status: 'pending_confirmation',
        message:
          'Estamos verificando a confirmação do seu pagamento. Assim que a Cakto aprovar, enviaremos o e-mail de ativação para definir sua senha.',
      });
      return;
    }

    try {
      // Strictly privacy-safe response: never returns PII, UIDs, names, or unlocks access
      const snap = await adminDb.collection('users').where('email', '==', email).limit(1).get();
      if (snap.empty) {
        res.json({
          status: 'pending_confirmation',
          message:
            'Ainda não recebemos a confirmação final da Cakto para este e-mail. Se acabou de pagar via Pix ou cartão, aguarde alguns instantes e verifique sua caixa de entrada.',
        });
        return;
      }

      const u = snap.docs[0].data() || {};
      const planStatus = String(u.planStatus || 'pendente_pagamento');
      const inviteStatus = String(u.inviteStatus || 'none');

      if (planStatus === 'ativo' && (u.accountActivated || inviteStatus === 'activated')) {
        res.json({
          status: 'already_activated',
          message:
            'Sua conta já está ativa! Acesse a tela de login com seu e-mail e senha (ou clique em "Esqueci minha senha").',
        });
        return;
      }

      if (planStatus === 'ativo' && inviteStatus === 'sent') {
        res.json({
          status: 'approved_email_sent',
          message:
            'Pagamento confirmado! Enviamos o e-mail "Seu acesso ao Flow Propostas está pronto!" com o botão ATIVAR MEU ACESSO. Confira também a caixa de spam.',
        });
        return;
      }

      if (planStatus === 'ativo' && (inviteStatus === 'failed' || inviteStatus === 'unconfigured')) {
        res.json({
          status: 'approved_email_retry',
          message:
            'Pagamento confirmado no sistema, porém houve pendência no envio automático do e-mail. Entre em contato com o suporte da Flow Genius informando o e-mail da compra.',
        });
        return;
      }

      res.json({
        status: 'pending_confirmation',
        message:
          'Estamos aguardando a notificação oficial de aprovação da Cakto. Assim que confirmada, você receberá o e-mail de ativação.',
      });
    } catch {
      res.json({
        status: 'pending_confirmation',
        message:
          'Estamos verificando a confirmação do seu pagamento. Confira seu e-mail nos próximos minutos.',
      });
    }
  });

  // ==========================================================================
  // Official Cakto Recurring Subscription Webhook (Idempotent & Audited)
  // ==========================================================================

  app.get('/api/webhooks/cakto', (req: Request, res: Response) => {
    const publicBase = getAppPublicUrl(req);
    res.json({
      ok: true,
      endpoint: '/api/webhooks/cakto',
      methodRequired: 'POST',
      webhookUrl: publicBase ? `${publicBase}/api/webhooks/cakto` : '/api/webhooks/cakto',
      caktoWebhookConfigured: isCaktoWebhookConfigured(),
      serviceAccountConfigured: hasServiceAccountCreds,
      emailServiceConfigured: isEmailServiceConfigured(),
      supportedEvents: [
        'purchase_approved',
        'subscription_created',
        'subscription_renewed',
        'subscription_canceled',
        'payment_overdue',
        'payment_refused',
        'refund',
        'chargeback',
      ],
    });
  });

  app.post('/api/webhooks/cakto', async (req: Request, res: Response) => {
    const webhookSecret = process.env.CAKTO_WEBHOOK_SECRET?.trim() || '';
    if (!webhookSecret) {
      res.status(503).json({
        error: 'Webhook da Cakto ainda não configurado (CAKTO_WEBHOOK_SECRET ausente).',
        code: 'CAKTO_WEBHOOK_NOT_CONFIGURED',
      });
      return;
    }

    const rawBody =
      (req as Request & { rawBody?: Buffer }).rawBody ||
      Buffer.from(JSON.stringify(req.body || {}));

    const sigCheck = verifyCaktoWebhookSignature({
      webhookSecret,
      rawBody,
      headers: req.headers,
      body: req.body,
    });

    const parsed = parseCaktoWebhookPayload(req.body);
    const adminDb = getAdminFirestoreIfConfigured();

    if (!sigCheck.valid) {
      if (adminDb) {
        await adminDb
          .collection('caktoEvents')
          .doc(makeServerId('cakto_invalid'))
          .set({
            id: parsed.eventDocId,
            eventType: (parsed.rawEvent || 'unknown').slice(0, 80),
            caktoSubscriptionId: parsed.caktoSubscriptionId,
            caktoTransactionId: parsed.caktoTransactionId,
            caktoProductId: parsed.caktoProductId,
            caktoOfferId: parsed.caktoOfferId,
            currency: parsed.currency,
            customerEmail: parsed.customerEmail,
            cycleId: parsed.cycleId,
            amountBRL: parsed.amountBRL,
            signatureValid: false,
            processed: false,
            idempotentDuplicate: false,
            status: 'invalid_signature',
            errorMessage: 'Assinatura do webhook Cakto inválida.',
            rawPayloadJson: parsed.sanitizedRawPayloadJson,
            receivedAt: FieldValue.serverTimestamp(),
          })
          .catch(() => {});
      }
      res.status(401).json({
        error: 'Assinatura do webhook Cakto inválida.',
        code: 'INVALID_WEBHOOK_SIGNATURE',
      });
      return;
    }

    if (!adminDb || !hasServiceAccountCreds) {
      res.status(503).json({
        error:
          'FIREBASE_SERVICE_ACCOUNT_JSON não configurado no servidor para gravação automática de assinaturas via webhook.',
        code: 'SERVICE_ACCOUNT_REQUIRED',
      });
      return;
    }

    try {
      const settingsSnap = await adminDb.collection('platformSettings').doc('global').get();
      const settingsData = settingsSnap.exists ? settingsSnap.data() || {} : {};
      const expectedProductId =
        process.env.CAKTO_PRODUCT_ID?.trim() || String(settingsData.caktoProductId || '').trim();
      const expectedOfferId =
        process.env.CAKTO_OFFER_ID?.trim() || String(settingsData.caktoOfferId || '').trim();

      const store = createFirestoreCaktoStore({
        adminDb,
        hasServiceAccount: hasServiceAccountCreds,
        monthlyGenerationLimit: Number(
          settingsData.defaultGenerationLimit ?? getMonthlyGenerationLimit()
        ),
        expectedAmountBRL: Number(process.env.CAKTO_EXPECTED_AMOUNT_BRL || 97),
        expectedProductId,
        expectedOfferId,
        appUrl: getAppPublicUrl(req),
        resendApiKey: process.env.RESEND_API_KEY?.trim() || '',
        emailFrom: process.env.EMAIL_FROM?.trim() || '',
      });

      const outcome = await processCaktoWebhookEvent({
        payload: req.body,
        store,
      });

      res.status(outcome.httpStatus).json(outcome.body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro interno ao processar webhook Cakto.';
      await adminDb
        .collection('caktoEvents')
        .doc(makeServerId('cakto_err'))
        .set({
          id: parsed.eventDocId,
          eventType: (parsed.rawEvent || 'error').slice(0, 80),
          caktoSubscriptionId: parsed.caktoSubscriptionId,
          caktoTransactionId: parsed.caktoTransactionId,
          caktoProductId: parsed.caktoProductId,
          caktoOfferId: parsed.caktoOfferId,
          currency: parsed.currency,
          customerEmail: parsed.customerEmail,
          cycleId: parsed.cycleId,
          amountBRL: parsed.amountBRL,
          signatureValid: true,
          processed: false,
          idempotentDuplicate: false,
          status: 'processing_error',
          errorMessage: msg.slice(0, 400),
          rawPayloadJson: parsed.sanitizedRawPayloadJson,
          receivedAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});
      res.status(500).json({ error: msg, code: 'WEBHOOK_PROCESSING_ERROR' });
    }
  });

  // ==========================================================================
  // Protected Proposal Generation Endpoint (Gemini Server-Side)
  // ==========================================================================

  app.post(
    '/api/proposals/generate',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const startedAt = Date.now();
      const uid = req.authUser!.uid;
      const idToken = req.authUser!.idToken;
      const uidTag = uid.slice(0, 8);
      const clientIp = req.ip || 'unknown';

      const logOp = (status: number, code: string) => {
        console.log(
          `[API] POST /api/proposals/generate uid=${uidTag} status=${status} code=${code} ms=${
            Date.now() - startedAt
          }`
        );
      };

      const ipCheck = checkRateLimit(ipMinuteWindow, clientIp, 20, 60_000);
      if (!ipCheck.allowed) {
        res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
        logOp(429, 'IP_RATE_LIMIT');
        res.status(429).json({
          error: `Muitas requisições deste endereço. Aguarde ${ipCheck.retryAfterSec}s para tentar novamente.`,
          code: 'RATE_LIMITED',
        });
        return;
      }

      const userMinCheck = checkRateLimit(userMinuteWindow, uid, 5, 60_000);
      if (!userMinCheck.allowed) {
        res.setHeader('Retry-After', String(userMinCheck.retryAfterSec));
        logOp(429, 'USER_MINUTE_LIMIT');
        res.status(429).json({
          error: `Limite de frequência atingido. Aguarde ${userMinCheck.retryAfterSec}s antes de gerar outra proposta.`,
          code: 'RATE_LIMITED',
        });
        return;
      }

      const userDayCheck = checkRateLimit(userDayWindow, uid, 40, 86_400_000);
      if (!userDayCheck.allowed) {
        logOp(429, 'USER_DAILY_LIMIT');
        res.status(429).json({
          error: 'Limite diário operacional de gerações atingido para esta conta.',
          code: 'DAILY_ABUSE_LIMIT',
        });
        return;
      }

      const rawIdemKey = req.headers['x-idempotency-key'];
      const idemKey =
        typeof rawIdemKey === 'string' && rawIdemKey.trim().length > 0
          ? `${uid}:${rawIdemKey.trim().slice(0, 128)}`
          : null;

      if (idemKey) {
        const cached = getCachedIdempotent(idemKey);
        if (cached) {
          logOp(200, 'IDEMPOTENT_HIT');
          res.json(cached);
          return;
        }
      }

      if (inFlightUsers.has(uid)) {
        logOp(409, 'CONCURRENT_IN_FLIGHT');
        res.status(409).json({
          error:
            'Já existe uma geração de proposta em andamento para sua conta. Aguarde a conclusão.',
          code: 'GENERATION_IN_PROGRESS',
        });
        return;
      }

      if (!isGeminiConfigured()) {
        logOp(503, 'GEMINI_NOT_CONFIGURED');
        res.status(503).json({
          error:
            'A integração com a API Gemini está pendente (GEMINI_API_KEY não configurada no servidor).',
          code: 'GEMINI_NOT_CONFIGURED',
        });
        return;
      }

      const validation = validateGenerateBody(req.body);
      if (!validation.valid) {
        logOp(400, 'VALIDATION_ERROR');
        res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' });
        return;
      }

      inFlightUsers.add(uid);
      try {
        const quotaRes = await fetchUserQuotaFromFirestore(uid, idToken);
        if (!quotaRes.ok) {
          const failedQuota = quotaRes as {
            ok: false;
            status: number;
            code: string;
            error: string;
          };
          logOp(failedQuota.status, failedQuota.code);
          res.status(failedQuota.status).json({
            error: failedQuota.error,
            code: failedQuota.code,
          });
          return;
        }

        const userRecord = quotaRes.record;

        if (userRecord.accountStatus === 'bloqueado') {
          logOp(403, 'ACCOUNT_BLOCKED');
          res.status(403).json({
            error: `Conta bloqueada pela administração${
              userRecord.blockedReason ? `: ${userRecord.blockedReason}` : '.'
            }`,
            code: 'ACCOUNT_BLOCKED',
          });
          return;
        }

        const isSuperAdmin = req.authUser!.tokenRole === 'SUPER_ADMIN';
        const nowMs = Date.now();
        const hasPaidActive =
          userRecord.planStatus === 'ativo' &&
          (userRecord.planExpiresAtMs === 0 || userRecord.planExpiresAtMs > nowMs);
        const hasCanceledPaidPeriod =
          userRecord.planStatus === 'cancelado' && userRecord.planExpiresAtMs > nowMs;
        const hasCourtesy =
          userRecord.courtesyActive &&
          (userRecord.courtesyExpiresAtMs === 0 || userRecord.courtesyExpiresAtMs > nowMs);

        if (!isSuperAdmin && !hasPaidActive && !hasCanceledPaidPeriod && !hasCourtesy) {
          logOp(403, `PLAN_${userRecord.planStatus.toUpperCase()}`);
          res.status(403).json({
            error:
              'Assinatura ativa obrigatória. Conclua ou regularize a assinatura mensal de R$ 97,00 pela Cakto para gerar propostas com IA.',
            code: 'PAYMENT_REQUIRED',
          });
          return;
        }

        if (userRecord.generationsUsed >= userRecord.generationLimit) {
          logOp(403, 'QUOTA_EXCEEDED');
          res.status(403).json({
            error: `Franquia mensal esgotada neste ciclo (${userRecord.generationsUsed}/${userRecord.generationLimit}). A renovação ocorre no próximo ciclo pago confirmado, sem acúmulo.`,
            code: 'QUOTA_EXCEEDED',
          });
          return;
        }

        const data = validation.data;
        const formattedPrice = formatBRL(data.priceBRL);

        const systemInstruction = `Você é um redator sênior de propostas comerciais B2B no Brasil, especialista em clareza executiva e precisão contratual.

REGRAS OBRIGATÓRIAS (VIOLAÇÃO INACEITÁVEL):
1. NUNCA inventar valores monetários, descontos, parcelamentos não informados, prazos diferentes, entregáveis extras, garantias, SLAs, certificações ou condições comerciais.
2. PRESERVAR FIELMENTE todos os dados fornecidos pelo usuário: nomes, valor (${formattedPrice}), prazo (${data.deadline}), condições de pagamento (${data.paymentTerms}), validade (${data.validity}) e cada item da lista de entregáveis.
3. Se uma informação opcional estiver ausente (ex.: sobre a empresa, observações ou contatos), NÃO inventar telefones, CNPJs, endereços, cases ou números fictícios. Use apenas os dados fornecidos ou redija de forma neutra omitindo dados inexistentes.
4. NUNCA prometer resultados financeiros, aumentos percentuais de vendas/leads ou garantias de ROI não fornecidos nos dados de entrada.
5. Escrever em Português do Brasil (pt-BR), com ortografia impecável e zero jargões vazios.
6. Aplicar exatamente o estilo solicitado: ${TONE_GUIDE[data.tone]}`;

        const userPrompt = `Redija os textos da proposta comercial e as três mensagens comerciais independentes com base EXCLUSIVA nos dados verificados abaixo:

DADOS COMERCIAIS FIXOS:
- Empresa prestadora: ${data.providerCompany}
- Contato/Assinatura da prestadora: ${data.providerContact || 'Não informado'}
- Sobre a empresa prestadora: ${data.companyAbout || 'Não informado'}
- Cliente: ${data.clientName}${data.clientCompany ? ` (${data.clientCompany})` : ''}
- Serviço: ${data.serviceName}
- Descrição do serviço: ${data.serviceDescription}
- Entregáveis confirmados:
${data.deliverables.map((item, idx) => `  ${idx + 1}. ${item}`).join('\n')}
- Objetivo da proposta: ${data.objective}
- Investimento total: ${formattedPrice}
- Prazo de execução: ${data.deadline}
- Condições de pagamento: ${data.paymentTerms}
- Validade da proposta: ${data.validity}
- Observações adicionais: ${data.notes || 'Nenhuma observação adicional informada'}

INSTRUÇÕES DE SAÍDA:
Retorne um JSON válido seguindo exatamente o schema especificado:
- sections:
  - coverSubtitle: subtítulo executivo conciso para a capa (máx. 140 caracteres).
  - companyPresentation: apresentação institucional clara da ${data.providerCompany} sem inventar prêmios, anos de mercado ou números não fornecidos (máx. 1200 caracteres).
  - contextAndObjective: contextualização fiel do objetivo informado pelo cliente (máx. 1200 caracteres).
  - solutionDescription: explicação estruturada da solução e benefícios práticos do serviço informado, sem promessas numéricas inventadas (máx. 1800 caracteres).
  - scopeNarrative: texto introdutório e organização lógica do escopo preservando exatamente os entregáveis listados (máx. 1500 caracteres).
  - investmentNotes: breve texto de apoio confirmando o valor exato de ${formattedPrice}, sem inventar descontos (máx. 800 caracteres).
  - timelineNotes: texto de apoio confirmando o prazo exato (${data.deadline}) sem alterar o prazo total (máx. 800 caracteres).
  - commercialConditions: redação formal das condições de pagamento (${data.paymentTerms}), validade (${data.validity}) e observações informadas (se houver) (máx. 1200 caracteres).
  - nextSteps: passos objetivos para aprovação e início do projeto (máx. 1000 caracteres).
  - companyContacts: bloco limpo de encerramento e contatos usando apenas os dados fornecidos (máx. 600 caracteres).
- messages:
  - whatsappSend: mensagem pronta para envio inicial da proposta pelo WhatsApp ao cliente ${data.clientName}, citando ${data.serviceName}, ${formattedPrice} e ${data.validity}, sem inventar links ou descontos (máx. 800 caracteres).
  - politeFollowUp: mensagem educada de acompanhamento após alguns dias do envio (máx. 700 caracteres).
  - negotiationResume: mensagem respeitosa de retomada de negociação próxima ao vencimento da validade (${data.validity}), mantendo os termos originais sem inventar descontos (máx. 700 caracteres).`;

        const ai = getAiClient();
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error('Tempo limite excedido ao aguardar resposta da IA.')),
            45_000
          )
        );

        const response = await Promise.race([
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: userPrompt,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  sections: {
                    type: Type.OBJECT,
                    properties: {
                      coverSubtitle: { type: Type.STRING },
                      companyPresentation: { type: Type.STRING },
                      contextAndObjective: { type: Type.STRING },
                      solutionDescription: { type: Type.STRING },
                      scopeNarrative: { type: Type.STRING },
                      investmentNotes: { type: Type.STRING },
                      timelineNotes: { type: Type.STRING },
                      commercialConditions: { type: Type.STRING },
                      nextSteps: { type: Type.STRING },
                      companyContacts: { type: Type.STRING },
                    },
                    required: [
                      'coverSubtitle',
                      'companyPresentation',
                      'contextAndObjective',
                      'solutionDescription',
                      'scopeNarrative',
                      'investmentNotes',
                      'timelineNotes',
                      'commercialConditions',
                      'nextSteps',
                      'companyContacts',
                    ],
                  },
                  messages: {
                    type: Type.OBJECT,
                    properties: {
                      whatsappSend: { type: Type.STRING },
                      politeFollowUp: { type: Type.STRING },
                      negotiationResume: { type: Type.STRING },
                    },
                    required: ['whatsappSend', 'politeFollowUp', 'negotiationResume'],
                  },
                },
                required: ['sections', 'messages'],
              },
            },
          }),
          timeoutPromise,
        ]);

        const rawText = response.text?.trim();
        if (!rawText) {
          logOp(502, 'EMPTY_AI_RESPONSE');
          res.status(502).json({
            error:
              'O modelo não retornou conteúdo para a proposta. Nenhum crédito foi descontado.',
            code: 'EMPTY_AI_RESPONSE',
          });
          return;
        }

        const parsed = JSON.parse(rawText) as {
          sections?: Record<string, unknown>;
          messages?: Record<string, unknown>;
        };

        if (!parsed.sections || !parsed.messages) {
          logOp(502, 'MALFORMED_AI_RESPONSE');
          res.status(502).json({
            error:
              'Resposta estruturada incompleta recebida da IA. Nenhum crédito foi descontado.',
            code: 'MALFORMED_AI_RESPONSE',
          });
          return;
        }

        const sanitizedSections = {
          coverSubtitle: clampText(parsed.sections.coverSubtitle, 300),
          companyPresentation: clampText(parsed.sections.companyPresentation, 3000),
          contextAndObjective: clampText(parsed.sections.contextAndObjective, 3000),
          solutionDescription: clampText(parsed.sections.solutionDescription, 4000),
          scopeNarrative: clampText(parsed.sections.scopeNarrative, 4000),
          investmentNotes: clampText(parsed.sections.investmentNotes, 2000),
          timelineNotes: clampText(parsed.sections.timelineNotes, 2000),
          commercialConditions: clampText(parsed.sections.commercialConditions, 2500),
          nextSteps: clampText(parsed.sections.nextSteps, 2500),
          companyContacts: clampText(parsed.sections.companyContacts, 1500),
        };

        const sanitizedMessages = {
          whatsappSend: clampText(parsed.messages.whatsappSend, 2000),
          politeFollowUp: clampText(parsed.messages.politeFollowUp, 2000),
          negotiationResume: clampText(parsed.messages.negotiationResume, 2000),
        };

        const commitRes = await commitQuotaIncrementOnFirestore(uid, idToken, userRecord);
        if (!commitRes.ok) {
          const commitErr = commitRes as { ok: false; error: string };
          logOp(409, 'QUOTA_COMMIT_CONFLICT');
          res.status(409).json({
            error: `Não foi possível confirmar o débito do crédito por concorrência ou expiração: ${commitErr.error}`,
            code: 'QUOTA_COMMIT_CONFLICT',
          });
          return;
        }

        const resultPayload = {
          sections: sanitizedSections,
          messages: sanitizedMessages,
          model: 'gemini-4-hydrogen',
          credits: {
            used: userRecord.generationsUsed + 1,
            limit: userRecord.generationLimit,
            remaining: Math.max(
              0,
              userRecord.generationLimit - (userRecord.generationsUsed + 1)
            ),
          },
        };

        if (idemKey) {
          setCachedIdempotent(idemKey, resultPayload);
        }

        logOp(200, 'SUCCESS');
        res.json(resultPayload);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro desconhecido ao gerar proposta.';
        const lower = msg.toLowerCase();
        if (lower.includes('429') || lower.includes('resource_exhausted')) {
          logOp(429, 'GEMINI_RATE_LIMIT');
          res.status(429).json({
            error:
              'Limite de requisições da API Gemini temporariamente atingido. Nenhum crédito da sua conta foi consumido. Tente novamente em instantes.',
            code: 'GEMINI_QUOTA_LIMIT',
          });
          return;
        }
        logOp(502, 'GEMINI_UPSTREAM_ERROR');
        res.status(502).json({
          error: `Falha ao gerar proposta com IA (nenhum crédito foi descontado): ${msg}`,
          code: 'GEMINI_UPSTREAM_ERROR',
        });
      } finally {
        inFlightUsers.delete(uid);
      }
    }
  );

  return app;
}

let cachedApiAppPromise: Promise<express.Express> | null = null;

export function getApiApp(): Promise<express.Express> {
  if (!cachedApiAppPromise) {
    cachedApiAppPromise = createApiApp().catch((err) => {
      cachedApiAppPromise = null;
      throw err;
    });
  }
  return cachedApiAppPromise;
}
