import crypto from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';

export type NormalizedCaktoEvent =
  | 'purchase_approved'
  | 'subscription_renewed'
  | 'subscription_canceled'
  | 'payment_overdue'
  | 'payment_refused'
  | 'refund'
  | 'chargeback'
  | 'unknown';

export interface ParsedCaktoPayload {
  rawEvent: string;
  normalizedEvent: NormalizedCaktoEvent;
  customerEmail: string;
  customerName: string;
  caktoCustomerId: string;
  caktoSubscriptionId: string;
  caktoTransactionId: string;
  caktoProductId: string;
  caktoOfferId: string;
  currency: string;
  paymentStatus: string;
  amountBRL: number;
  amountValid: boolean;
  cycleId: string;
  nextExpiresAtMs: number | null;
  eventKeyHash: string;
  eventDocId: string;
  sanitizedRawPayloadJson: string;
}

export interface CaktoProcessStore {
  hasServiceAccount: boolean;
  monthlyGenerationLimit: number;
  expectedAmountBRL: number;
  expectedProductId: string;
  expectedOfferId: string;
  appUrl: string;
  resendApiKey: string;
  emailFrom: string;
  findUserByEmail: (email: string) => Promise<{ uid: string; data: Record<string, unknown> } | null>;
  getEventDoc: (eventDocId: string) => Promise<Record<string, unknown> | null>;
  setEventDoc: (eventDocId: string, data: Record<string, unknown>) => Promise<void>;
  ensureAuthAndUserForPurchase: (params: {
    email: string;
    name: string;
    caktoSubscriptionId: string;
    caktoCustomerId: string;
    monthlyLimit: number;
  }) => Promise<{ uid: string; data: Record<string, unknown>; createdNewAccount: boolean }>;
  updateUserDoc: (uid: string, fields: Record<string, unknown>) => Promise<void>;
  createBillingTransaction: (txId: string, data: Record<string, unknown>) => Promise<void>;
  createCreditLog: (id: string, data: Record<string, unknown>) => Promise<void>;
  createEmailLog: (data: {
    uid: string;
    toEmail: string;
    type: string;
    provider: string;
    status: 'sent' | 'failed' | 'unconfigured';
    errorMessage?: string;
    actorUid: string;
  }) => Promise<void>;
  createAuditLog: (data: {
    action: string;
    actorUid: string;
    actorEmail: string;
    targetUid?: string;
    targetEmail?: string;
    reason?: string;
    details: string;
  }) => Promise<void>;
  issueActivationToken: (uid: string, email: string) => Promise<{ rawToken: string; expiresAtMs: number }>;
  sendTransactionalEmail?: (params: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function makeServerId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function hashActivationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function normalizeCaktoEventType(rawEvent: string): NormalizedCaktoEvent {
  const e = rawEvent.trim().toLowerCase();
  if (
    ['purchase_approved', 'paid', 'order.paid', 'compra_aprovada', 'subscription_created'].includes(e)
  ) {
    return 'purchase_approved';
  }
  if (
    ['subscription_renewed', 'subscription.renewed', 'renovacao', 'assinatura_renovada'].includes(e)
  ) {
    return 'subscription_renewed';
  }
  if (
    [
      'subscription_canceled',
      'subscription.canceled',
      'assinatura_cancelada',
      'canceled',
      'subscription_cancelled',
    ].includes(e)
  ) {
    return 'subscription_canceled';
  }
  if (
    [
      'subscription_overdue',
      'payment_overdue',
      'overdue',
      'pagamento_atrasado',
      'subscription_expired',
    ].includes(e)
  ) {
    return 'payment_overdue';
  }
  if (
    [
      'subscription_renewal_refused',
      'purchase_refused',
      'payment_refused',
      'refused',
      'pagamento_recusado',
    ].includes(e)
  ) {
    return 'payment_refused';
  }
  if (['refund', 'order.refunded', 'reembolso', 'purchase_refunded'].includes(e)) {
    return 'refund';
  }
  if (['chargeback', 'order.chargeback', 'dispute', 'purchase_chargeback'].includes(e)) {
    return 'chargeback';
  }
  return 'unknown';
}

export function verifyCaktoWebhookSignature(params: {
  webhookSecret: string;
  rawBody: Buffer;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
}): { valid: boolean; method: string } {
  const secret = params.webhookSecret.trim();
  if (!secret) return { valid: false, method: 'no_secret_configured' };

  const getHeader = (name: string): string => {
    const val = params.headers[name.toLowerCase()];
    if (Array.isArray(val)) return String(val[0] || '').trim();
    return typeof val === 'string' ? val.trim() : '';
  };

  const sigHeaderRaw = getHeader('x-cakto-signature');
  const sigHeader = sigHeaderRaw.replace(/^sha256=/i, '').trim();
  const timestampHeader = getHeader('x-cakto-timestamp');
  const secretHeader = getHeader('x-webhook-secret');

  if (sigHeader && timestampHeader) {
    const expectedTsHmac = crypto
      .createHmac('sha256', secret)
      .update(`${timestampHeader}.${params.rawBody.toString('utf8')}`)
      .digest('hex');
    if (safeTimingEqual(sigHeader.toLowerCase(), expectedTsHmac.toLowerCase())) {
      return { valid: true, method: 'hmac_timestamp_body' };
    }
  }

  if (sigHeader) {
    const expectedRawHmac = crypto
      .createHmac('sha256', secret)
      .update(params.rawBody)
      .digest('hex');
    if (
      safeTimingEqual(sigHeader.toLowerCase(), expectedRawHmac.toLowerCase()) ||
      safeTimingEqual(sigHeaderRaw, secret)
    ) {
      return { valid: true, method: 'hmac_raw_body' };
    }
  }

  if (secretHeader && safeTimingEqual(secretHeader, secret)) {
    return { valid: true, method: 'x_webhook_secret_header' };
  }

  const bodySecret =
    params.body &&
    typeof params.body === 'object' &&
    typeof (params.body as Record<string, unknown>).secret === 'string'
      ? String((params.body as Record<string, unknown>).secret).trim()
      : '';

  if (bodySecret && safeTimingEqual(bodySecret, secret)) {
    return { valid: true, method: 'body_secret' };
  }

  return { valid: false, method: 'none_matched' };
}

function sanitizePayloadForStorage(input: unknown): string {
  const redact = (val: unknown, depth = 0): unknown => {
    if (depth > 5) return '[truncated]';
    if (Array.isArray(val)) return val.slice(0, 20).map((item) => redact(item, depth + 1));
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        const lower = k.toLowerCase();
        if (['secret', 'token', 'password', 'apikey', 'signature'].includes(lower)) {
          out[k] = '[REDACTED]';
        } else {
          out[k] = redact(v, depth + 1);
        }
      }
      return out;
    }
    return val;
  };
  try {
    return JSON.stringify(redact(input)).slice(0, 3500);
  } catch {
    return '{}';
  }
}

function parseOptionalTimestampMs(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1_000_000_000) {
    return raw < 10_000_000_000 ? Math.round(raw * 1000) : Math.round(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw.trim());
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return null;
}

export function parseCaktoWebhookPayload(payloadInput: unknown): ParsedCaktoPayload {
  const payload =
    payloadInput && typeof payloadInput === 'object'
      ? (payloadInput as Record<string, unknown>)
      : {};
  const rawEvent = String(payload.event || '').trim();
  const normalizedEvent = normalizeCaktoEventType(rawEvent);

  const dataObj =
    payload.data && typeof payload.data === 'object'
      ? (payload.data as Record<string, unknown>)
      : payload;
  const customerObj =
    dataObj.customer && typeof dataObj.customer === 'object'
      ? (dataObj.customer as Record<string, unknown>)
      : {};
  const productObj =
    dataObj.product && typeof dataObj.product === 'object'
      ? (dataObj.product as Record<string, unknown>)
      : {};
  const offerObj =
    dataObj.offer && typeof dataObj.offer === 'object'
      ? (dataObj.offer as Record<string, unknown>)
      : {};
  const subscriptionObj =
    dataObj.subscription && typeof dataObj.subscription === 'object'
      ? (dataObj.subscription as Record<string, unknown>)
      : {};

  const customerEmail = String(customerObj.email || dataObj.customerEmail || payload.email || '')
    .trim()
    .toLowerCase()
    .slice(0, 160);
  const customerName = String(
    customerObj.name || dataObj.customerName || customerEmail.split('@')[0] || 'Cliente'
  )
    .trim()
    .slice(0, 120);

  const caktoCustomerId = String(customerObj.id || dataObj.customerId || '')
    .trim()
    .slice(0, 128);

  const caktoTransactionId = String(
    dataObj.id || dataObj.transactionId || dataObj.refId || dataObj.orderId || payload.id || ''
  )
    .trim()
    .slice(0, 128);

  const explicitSubId = String(
    subscriptionObj.id || dataObj.subscriptionId || dataObj.subscription_id || ''
  )
    .trim()
    .slice(0, 128);
  const caktoSubscriptionId =
    explicitSubId ||
    (String(offerObj.type || '').toLowerCase() === 'subscription' ? caktoTransactionId : '');

  const caktoProductId = String(
    productObj.id || productObj.short_id || dataObj.productId || dataObj.product_id || ''
  )
    .trim()
    .slice(0, 120);
  const caktoOfferId = String(offerObj.id || dataObj.offerId || dataObj.offer_id || '')
    .trim()
    .slice(0, 120);

  const currency = String(dataObj.currency || 'BRL')
    .trim()
    .toUpperCase()
    .slice(0, 16);
  const paymentStatus = String(dataObj.status || subscriptionObj.status || '')
    .trim()
    .toLowerCase()
    .slice(0, 40);

  const rawAmount = dataObj.amountBRL ?? dataObj.amount ?? dataObj.paidAmount;
  const parsedAmount =
    rawAmount === undefined || rawAmount === null || rawAmount === ''
      ? NaN
      : Number(rawAmount);
  const amountValid = Number.isFinite(parsedAmount) && parsedAmount >= 0;
  const amountBRL = amountValid ? parsedAmount : 0;

  const cycleId = String(
    dataObj.cycleId ||
      subscriptionObj.current_period_id ||
      caktoTransactionId ||
      caktoSubscriptionId ||
      ''
  )
    .trim()
    .slice(0, 128);

  const nextExpiresAtMs =
    parseOptionalTimestampMs(dataObj.nextBillingAtMs) ||
    parseOptionalTimestampMs(subscriptionObj.next_payment_date) ||
    parseOptionalTimestampMs(subscriptionObj.current_period_end) ||
    parseOptionalTimestampMs(dataObj.next_payment_date) ||
    parseOptionalTimestampMs(dataObj.expiresAt);

  const eventKeyHash = crypto
    .createHash('sha256')
    .update(`${rawEvent}|${customerEmail}|${cycleId}|${caktoSubscriptionId}`)
    .digest('hex')
    .slice(0, 24);
  const eventDocId = `cakto_${eventKeyHash}`;

  return {
    rawEvent,
    normalizedEvent,
    customerEmail,
    customerName,
    caktoCustomerId,
    caktoSubscriptionId,
    caktoTransactionId,
    caktoProductId,
    caktoOfferId,
    currency,
    paymentStatus,
    amountBRL,
    amountValid,
    cycleId,
    nextExpiresAtMs,
    eventKeyHash,
    eventDocId,
    sanitizedRawPayloadJson: sanitizePayloadForStorage(payloadInput),
  };
}

export function buildActivationEmailContent(params: {
  activationUrl: string;
}): { subject: string; html: string; text: string } {
  const subject = 'Seu acesso ao Flow Propostas está pronto!';
  const safeUrl = params.activationUrl.trim();
  const text = [
    'Olá!',
    '',
    'Seu pagamento foi confirmado e sua assinatura do Flow Propostas está pronta para ativação.',
    'Clique no botão abaixo para criar sua senha e começar a utilizar a ferramenta.',
    '',
    `ATIVAR MEU ACESSO: ${safeUrl}`,
    '',
    'Este link é pessoal, de uso único e expira em 24 horas.',
    '',
    'Equipe Flow Genius',
    'Automação & Inteligência Artificial',
  ].join('\n');

  const html = `<!doctype html>
<html lang="pt-BR">
<body style="margin:0;padding:0;background-color:#080808;font-family:Arial,Helvetica,sans-serif;color:#F5F5F5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#080808;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#171719;border:1px solid #2A2A2E;border-radius:16px;padding:32px;">
          <tr>
            <td>
              <p style="margin:0 0 12px 0;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#FF8A30;">
                Flow Propostas · Flow Genius
              </p>
              <h1 style="margin:0 0 20px 0;font-size:22px;line-height:1.3;color:#F5F5F5;">
                Seu acesso ao Flow Propostas está pronto!
              </h1>
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#E5E5E7;">
                Olá!
              </p>
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#E5E5E7;">
                Seu pagamento foi confirmado e sua assinatura do Flow Propostas está pronta para ativação.
              </p>
              <p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#E5E5E7;">
                Clique no botão abaixo para criar sua senha e começar a utilizar a ferramenta.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px 0;">
                <tr>
                  <td style="border-radius:10px;background-color:#FF6200;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;font-size:14px;font-weight:700;color:#080808;text-decoration:none;letter-spacing:0.03em;">
                      ATIVAR MEU ACESSO
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 24px 0;font-size:12px;line-height:1.5;color:#A9ABB3;word-break:break-all;">
                Caso o botão não funcione, copie e cole este link único no navegador (válido por 24 horas):<br/>
                <a href="${safeUrl}" style="color:#FF8A30;">${safeUrl}</a>
              </p>
              <hr style="border:none;border-top:1px solid #2A2A2E;margin:24px 0;" />
              <p style="margin:0;font-size:13px;font-weight:700;color:#F5F5F5;">
                Equipe Flow Genius
              </p>
              <p style="margin:4px 0 0 0;font-size:12px;color:#A9ABB3;">
                Automação &amp; Inteligência Artificial
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}

export async function dispatchActivationInvite(params: {
  store: CaktoProcessStore;
  uid: string;
  toEmail: string;
  type: 'activation_invite' | 'password_reset';
  actorUid: string;
}): Promise<{ sent: boolean; status: 'sent' | 'failed' | 'unconfigured'; message: string }> {
  const { store, uid, toEmail, type, actorUid } = params;
  if (!store.hasServiceAccount) {
    const msg =
      'FIREBASE_SERVICE_ACCOUNT_JSON não configurado para emitir token único de ativação no servidor.';
    await store.createEmailLog({
      uid,
      toEmail,
      type,
      provider: store.resendApiKey ? 'resend' : 'none',
      status: 'unconfigured',
      errorMessage: msg,
      actorUid,
    });
    return { sent: false, status: 'unconfigured', message: msg };
  }

  if (!store.resendApiKey || !store.emailFrom) {
    const msg =
      'Serviço de e-mail transacional não configurado no servidor (defina RESEND_API_KEY e EMAIL_FROM).';
    await store.createEmailLog({
      uid,
      toEmail,
      type,
      provider: 'none',
      status: 'unconfigured',
      errorMessage: msg,
      actorUid,
    });
    return { sent: false, status: 'unconfigured', message: msg };
  }

  if (!store.appUrl) {
    const msg = 'APP_URL não configurada para gerar o link de ativação da conta.';
    await store.createEmailLog({
      uid,
      toEmail,
      type,
      provider: 'resend',
      status: 'unconfigured',
      errorMessage: msg,
      actorUid,
    });
    return { sent: false, status: 'unconfigured', message: msg };
  }

  try {
    const { rawToken } = await store.issueActivationToken(uid, toEmail);
    const activationUrl = `${store.appUrl.replace(/\/+$/, '')}/ativar-acesso?token=${encodeURIComponent(
      rawToken
    )}`;
    const content = buildActivationEmailContent({ activationUrl });

    let sendResult: { ok: boolean; error?: string };
    if (store.sendTransactionalEmail) {
      sendResult = await store.sendTransactionalEmail({
        to: toEmail,
        subject: content.subject,
        html: content.html,
        text: content.text,
      });
    } else {
      const mailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(4000),
        headers: {
          Authorization: `Bearer ${store.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: store.emailFrom,
          to: [toEmail],
          subject: content.subject,
          html: content.html,
          text: content.text,
        }),
      });
      if (!mailRes.ok) {
        const errBody = await mailRes.text().catch(() => '');
        sendResult = {
          ok: false,
          error: `Provedor de e-mail retornou HTTP ${mailRes.status}: ${errBody.slice(0, 220)}`,
        };
      } else {
        sendResult = { ok: true };
      }
    }

    if (!sendResult.ok) {
      const errMsg = sendResult.error || 'Falha desconhecida no provedor de e-mail.';
      await store.createEmailLog({
        uid,
        toEmail,
        type,
        provider: 'resend',
        status: 'failed',
        errorMessage: errMsg,
        actorUid,
      });
      return { sent: false, status: 'failed', message: errMsg };
    }

    await store.createEmailLog({
      uid,
      toEmail,
      type,
      provider: 'resend',
      status: 'sent',
      actorUid,
    });
    return {
      sent: true,
      status: 'sent',
      message: `E-mail de ativação enviado para ${toEmail}.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao enviar e-mail transacional.';
    await store.createEmailLog({
      uid,
      toEmail,
      type,
      provider: 'resend',
      status: 'failed',
      errorMessage: msg,
      actorUid,
    });
    return { sent: false, status: 'failed', message: msg };
  }
}

export interface ProcessWebhookOutcome {
  httpStatus: number;
  body: Record<string, unknown>;
}

export async function processCaktoWebhookEvent(params: {
  payload: unknown;
  store: CaktoProcessStore;
  forceReprocess?: boolean;
  actorUid?: string;
}): Promise<ProcessWebhookOutcome> {
  const parsed = parseCaktoWebhookPayload(params.payload);
  const { store } = params;
  const nowMs = Date.now();

  const buildEventRecord = (overrides: Record<string, unknown>) => ({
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
    signatureValid: true,
    processed: false,
    idempotentDuplicate: false,
    status: 'received',
    errorMessage: '',
    rawPayloadJson: parsed.sanitizedRawPayloadJson,
    receivedAt: FieldValue.serverTimestamp(),
    ...overrides,
  });

  if (!parsed.rawEvent || !parsed.customerEmail || !parsed.customerEmail.includes('@')) {
    await store.setEventDoc(
      makeServerId('cakto_bad'),
      buildEventRecord({
        eventType: (parsed.rawEvent || 'invalid').slice(0, 80),
        status: 'invalid_payload',
        errorMessage: 'event ou customer.email ausente ou inválido no payload.',
      })
    );
    return {
      httpStatus: 400,
      body: {
        error: 'Payload de webhook Cakto inválido (event ou customer.email ausente).',
        code: 'INVALID_WEBHOOK_PAYLOAD',
      },
    };
  }

  // Validate product / offer identifiers if configured
  if (store.expectedProductId && parsed.caktoProductId !== store.expectedProductId) {
    const errMsg = `Produto Cakto divergente (${parsed.caktoProductId || 'ausente'} != ${store.expectedProductId}).`;
    await store.setEventDoc(
      parsed.eventDocId,
      buildEventRecord({ status: 'product_mismatch', errorMessage: errMsg })
    );
    return {
      httpStatus: 422,
      body: { error: errMsg, code: 'CAKTO_PRODUCT_MISMATCH' },
    };
  }

  if (store.expectedOfferId && parsed.caktoOfferId !== store.expectedOfferId) {
    const errMsg = `Oferta Cakto divergente (${parsed.caktoOfferId || 'ausente'} != ${store.expectedOfferId}).`;
    await store.setEventDoc(
      parsed.eventDocId,
      buildEventRecord({ status: 'offer_mismatch', errorMessage: errMsg })
    );
    return {
      httpStatus: 422,
      body: { error: errMsg, code: 'CAKTO_OFFER_MISMATCH' },
    };
  }

  // Idempotency check (unless admin triggered safe manual reprocess on failed/pending event)
  const existingEvent = await store.getEventDoc(parsed.eventDocId);
  if (!params.forceReprocess && existingEvent && existingEvent.processed === true) {
    return {
      httpStatus: 200,
      body: { ok: true, idempotent: true, eventDocId: parsed.eventDocId },
    };
  }

  // Validate approved payment invariants BEFORE touching subscription access
  if (
    parsed.normalizedEvent === 'purchase_approved' ||
    parsed.normalizedEvent === 'subscription_renewed'
  ) {
    if (parsed.currency !== 'BRL') {
      const errMsg = `Moeda inválida para assinatura nacional: ${parsed.currency}.`;
      await store.setEventDoc(
        parsed.eventDocId,
        buildEventRecord({ status: 'invalid_currency', errorMessage: errMsg })
      );
      return { httpStatus: 422, body: { error: errMsg, code: 'INVALID_CURRENCY' } };
    }

    const rejectedStatuses = ['refused', 'canceled', 'cancelled', 'refunded', 'chargedback', 'pending', 'waiting_payment', 'overdue'];
    if (parsed.paymentStatus && rejectedStatuses.includes(parsed.paymentStatus)) {
      const errMsg = `Status de pagamento não aprovado no payload (${parsed.paymentStatus}).`;
      await store.setEventDoc(
        parsed.eventDocId,
        buildEventRecord({ status: 'payment_not_approved', errorMessage: errMsg })
      );
      return { httpStatus: 422, body: { error: errMsg, code: 'PAYMENT_NOT_APPROVED' } };
    }

    if (!parsed.amountValid || parsed.amountBRL + 0.01 < store.expectedAmountBRL) {
      const errMsg = `Valor pago divergente do plano mensal de R$ ${store.expectedAmountBRL.toFixed(
        2
      )} (recebido: ${parsed.amountValid ? parsed.amountBRL : 'ausente'}).`;
      await store.setEventDoc(
        parsed.eventDocId,
        buildEventRecord({ status: 'amount_mismatch', errorMessage: errMsg })
      );
      return { httpStatus: 422, body: { error: errMsg, code: 'AMOUNT_MISMATCH' } };
    }
  }

  // Locate or create Firebase Auth + Firestore user
  let targetUser = await store.findUserByEmail(parsed.customerEmail);
  let createdNewAccount = false;

  if (!targetUser && parsed.normalizedEvent === 'purchase_approved') {
    const ensured = await store.ensureAuthAndUserForPurchase({
      email: parsed.customerEmail,
      name: parsed.customerName,
      caktoSubscriptionId: parsed.caktoSubscriptionId,
      caktoCustomerId: parsed.caktoCustomerId,
      monthlyLimit: store.monthlyGenerationLimit,
    });
    targetUser = { uid: ensured.uid, data: ensured.data };
    createdNewAccount = ensured.createdNewAccount;
  }

  if (!targetUser) {
    await store.setEventDoc(
      parsed.eventDocId,
      buildEventRecord({
        status: 'subscriber_not_found',
        errorMessage: 'Assinante não localizado para este evento.',
      })
    );
    return {
      httpStatus: 404,
      body: {
        error: 'Usuário correspondente ao e-mail da assinatura não encontrado.',
        code: 'SUBSCRIBER_NOT_FOUND',
      },
    };
  }

  const subscriberUid = targetUser.uid;
  const existingUserData = targetUser.data;
  const existingExpiresAtMs = Number(existingUserData.planExpiresAtMs || 0);

  if (
    parsed.normalizedEvent === 'purchase_approved' ||
    parsed.normalizedEvent === 'subscription_renewed'
  ) {
    // Guard against delayed out-of-order purchase_approved overwriting refund/chargeback on same cycle
    if (
      parsed.cycleId &&
      existingUserData.lastCycleId === parsed.cycleId &&
      ['reembolsado', 'chargeback'].includes(String(existingUserData.planStatus || ''))
    ) {
      await store.setEventDoc(
        parsed.eventDocId,
        buildEventRecord({
          processed: true,
          idempotentDuplicate: true,
          status: 'out_of_order_ignored',
          errorMessage: 'Evento antigo ignorado porque o ciclo já teve reembolso/chargeback.',
        })
      );
      return {
        httpStatus: 200,
        body: { ok: true, idempotent: true, ignoredOutOfOrder: true },
      };
    }

    if (
      !params.forceReprocess &&
      parsed.cycleId &&
      existingUserData.lastCycleId === parsed.cycleId &&
      existingUserData.planStatus === 'ativo'
    ) {
      await store.setEventDoc(
        parsed.eventDocId,
        buildEventRecord({
          processed: true,
          idempotentDuplicate: true,
          status: 'idempotent_skip',
          errorMessage: '',
        })
      );
      return {
        httpStatus: 200,
        body: { ok: true, idempotent: true, cycleId: parsed.cycleId },
      };
    }

    const effectiveCycleId = parsed.cycleId || `cycle_${nowMs}`;
    const baseMs =
      parsed.normalizedEvent === 'subscription_renewed'
        ? Math.max(nowMs, existingExpiresAtMs)
        : nowMs;
    const nextExpiresAtMs =
      parsed.nextExpiresAtMs && parsed.nextExpiresAtMs > nowMs
        ? parsed.nextExpiresAtMs
        : baseMs + 31 * 24 * 60 * 60 * 1000;

    const alreadyActivated = Boolean(existingUserData.accountActivated);

    await store.updateUserDoc(subscriberUid, {
      planTier: 'mensal',
      planStatus: 'ativo',
      accessType: 'assinatura_cakto',
      caktoSubscriptionId:
        parsed.caktoSubscriptionId || existingUserData.caktoSubscriptionId || '',
      caktoCustomerId: parsed.caktoCustomerId || existingUserData.caktoCustomerId || '',
      caktoStatus: 'active',
      billingProvider: 'cakto',
      activatedAtMs: existingUserData.activatedAtMs || nowMs,
      planExpiresAtMs: nextExpiresAtMs,
      lastCycleId: effectiveCycleId,
      generationsUsed: 0,
      generationLimit: store.monthlyGenerationLimit,
    });

    await store.createBillingTransaction(`tx_${parsed.eventKeyHash}`, {
      id: `tx_${parsed.eventKeyHash}`,
      uid: subscriberUid,
      customerEmail: parsed.customerEmail,
      caktoSubscriptionId: parsed.caktoSubscriptionId,
      caktoTransactionId: parsed.caktoTransactionId,
      cycleId: effectiveCycleId,
      eventType: parsed.normalizedEvent,
      amountBRL: parsed.amountBRL,
      status: 'paid',
      periodStartMs: nowMs,
      periodEndMs: nextExpiresAtMs,
    });

    await store.createCreditLog(makeServerId('cred'), {
      uid: subscriberUid,
      targetEmail: parsed.customerEmail,
      actionType: 'cycle_renewal',
      delta: store.monthlyGenerationLimit,
      previousLimit: Number(existingUserData.generationLimit || store.monthlyGenerationLimit),
      newLimit: store.monthlyGenerationLimit,
      reason: `Ciclo Cakto confirmado (${parsed.normalizedEvent}) — renovado sem acúmulo`,
      actorUid: params.actorUid || 'cakto_webhook',
      actorEmail: 'cakto@webhook',
    });

    let inviteResult: { sent: boolean; status: string; message: string } | null = null;
    if (parsed.normalizedEvent === 'purchase_approved') {
      if (!alreadyActivated || createdNewAccount) {
        inviteResult = await dispatchActivationInvite({
          store,
          uid: subscriberUid,
          toEmail: parsed.customerEmail,
          type: 'activation_invite',
          actorUid: params.actorUid || 'cakto_webhook',
        });
        await store.updateUserDoc(subscriberUid, {
          accountActivated: false,
          inviteStatus: inviteResult.status,
          inviteSentAtMs: inviteResult.sent ? Date.now() : Number(existingUserData.inviteSentAtMs || 0),
        });
      } else {
        await store.updateUserDoc(subscriberUid, {
          accountActivated: true,
          inviteStatus: 'activated',
        });
      }
    }

    await store.setEventDoc(
      parsed.eventDocId,
      buildEventRecord({
        cycleId: effectiveCycleId,
        processed: true,
        status: 'processed_active',
        errorMessage:
          inviteResult && !inviteResult.sent
            ? `Assinatura ativada; falha no e-mail: ${inviteResult.message}`
            : '',
      })
    );

    return {
      httpStatus: 200,
      body: {
        ok: true,
        status: 'ativo',
        createdNewAccount,
        alreadyActivated,
        inviteStatus: inviteResult ? inviteResult.status : 'activated',
        generationLimit: store.monthlyGenerationLimit,
      },
    };
  }

  const statusMap: Record<
    string,
    { planStatus: string; caktoStatus: string; txStatus: string }
  > = {
    subscription_canceled: {
      planStatus: 'cancelado',
      caktoStatus: 'canceled',
      txStatus: 'canceled',
    },
    payment_overdue: {
      planStatus: 'atrasado',
      caktoStatus: 'overdue',
      txStatus: 'overdue',
    },
    payment_refused: {
      planStatus: 'recusado',
      caktoStatus: 'refused',
      txStatus: 'refused',
    },
    refund: {
      planStatus: 'reembolsado',
      caktoStatus: 'refunded',
      txStatus: 'refunded',
    },
    chargeback: {
      planStatus: 'chargeback',
      caktoStatus: 'chargedback',
      txStatus: 'chargeback',
    },
  };

  const mapped = statusMap[parsed.normalizedEvent];
  if (mapped) {
    // On cancelation, preserve remaining paid period (planExpiresAtMs) so customer keeps access until period ends.
    // On refund or chargeback, revoke access period immediately.
    const nextPlanExpiresAtMs =
      parsed.normalizedEvent === 'refund' || parsed.normalizedEvent === 'chargeback'
        ? nowMs
        : parsed.nextExpiresAtMs && parsed.nextExpiresAtMs > nowMs
        ? parsed.nextExpiresAtMs
        : existingExpiresAtMs;

    await store.updateUserDoc(subscriberUid, {
      planStatus: mapped.planStatus,
      caktoStatus: mapped.caktoStatus,
      caktoSubscriptionId:
        parsed.caktoSubscriptionId || existingUserData.caktoSubscriptionId || '',
      planExpiresAtMs: nextPlanExpiresAtMs,
    });

    await store.createBillingTransaction(`tx_${parsed.eventKeyHash}`, {
      id: `tx_${parsed.eventKeyHash}`,
      uid: subscriberUid,
      customerEmail: parsed.customerEmail,
      caktoSubscriptionId: parsed.caktoSubscriptionId,
      caktoTransactionId: parsed.caktoTransactionId,
      cycleId: parsed.cycleId,
      eventType: parsed.normalizedEvent,
      amountBRL: parsed.amountBRL,
      status: mapped.txStatus,
      periodStartMs: nowMs,
      periodEndMs: nextPlanExpiresAtMs,
    });

    await store.setEventDoc(
      parsed.eventDocId,
      buildEventRecord({
        processed: true,
        status: `processed_${mapped.planStatus}`,
      })
    );

    return {
      httpStatus: 200,
      body: {
        ok: true,
        status: mapped.planStatus,
        planExpiresAtMs: nextPlanExpiresAtMs,
      },
    };
  }

  await store.setEventDoc(
    parsed.eventDocId,
    buildEventRecord({
      processed: true,
      status: 'ignored_event',
    })
  );

  return {
    httpStatus: 200,
    body: { ok: true, ignoredEvent: parsed.rawEvent },
  };
}

export function createFirestoreCaktoStore(params: {
  adminDb: Firestore | null;
  hasServiceAccount: boolean;
  monthlyGenerationLimit: number;
  expectedAmountBRL: number;
  expectedProductId: string;
  expectedOfferId: string;
  appUrl: string;
  resendApiKey: string;
  emailFrom: string;
}): CaktoProcessStore {
  const requireDb = (): Firestore => {
    if (!params.adminDb) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON não configurado no servidor.');
    }
    return params.adminDb;
  };

  return {
    hasServiceAccount: params.hasServiceAccount,
    monthlyGenerationLimit: params.monthlyGenerationLimit,
    expectedAmountBRL: params.expectedAmountBRL,
    expectedProductId: params.expectedProductId,
    expectedOfferId: params.expectedOfferId,
    appUrl: params.appUrl,
    resendApiKey: params.resendApiKey,
    emailFrom: params.emailFrom,
    findUserByEmail: async (email: string) => {
      const db = requireDb();
      const snap = await db.collection('users').where('email', '==', email).limit(1).get();
      if (snap.empty) return null;
      return { uid: snap.docs[0].id, data: snap.docs[0].data() };
    },
    getEventDoc: async (eventDocId: string) => {
      const db = requireDb();
      const snap = await db.collection('caktoEvents').doc(eventDocId).get();
      return snap.exists ? snap.data() || {} : null;
    },
    setEventDoc: async (eventDocId: string, data: Record<string, unknown>) => {
      const db = requireDb();
      await db.collection('caktoEvents').doc(eventDocId).set(data, { merge: true });
    },
    ensureAuthAndUserForPurchase: async ({
      email,
      name,
      caktoSubscriptionId,
      caktoCustomerId,
      monthlyLimit,
    }) => {
      const db = requireDb();
      let authUser;
      let createdNewAccount = false;
      try {
        authUser = await getAuth().getUserByEmail(email);
      } catch {
        // Never set a default/shared password; buyer creates their own password via single-use activation link
        authUser = await getAuth().createUser({
          email,
          displayName: name,
          emailVerified: false,
        });
        createdNewAccount = true;
      }

      const uid = authUser.uid;
      const userRef = db.collection('users').doc(uid);
      const snap = await userRef.get();
      if (snap.exists) {
        return { uid, data: snap.data() || {}, createdNewAccount };
      }

      const newDoc: Record<string, unknown> = {
        uid,
        email,
        displayName: name,
        role: 'user',
        accountStatus: 'ativo',
        planTier: 'mensal',
        planStatus: 'pendente_pagamento',
        accessType: 'nenhum',
        courtesyActive: false,
        courtesyExpiresAtMs: 0,
        caktoSubscriptionId,
        caktoCustomerId,
        caktoStatus: 'pending',
        planExpiresAtMs: 0,
        activatedAtMs: 0,
        lastAccessAtMs: 0,
        billingProvider: 'cakto',
        lastCycleId: '',
        accountActivated: false,
        inviteStatus: 'none',
        inviteSentAtMs: 0,
        generationsUsed: 0,
        generationLimit: monthlyLimit,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      await userRef.set(newDoc);
      return { uid, data: newDoc, createdNewAccount };
    },
    updateUserDoc: async (uid: string, fields: Record<string, unknown>) => {
      const db = requireDb();
      await db
        .collection('users')
        .doc(uid)
        .update({
          ...fields,
          updatedAt: FieldValue.serverTimestamp(),
        });
    },
    createBillingTransaction: async (txId: string, data: Record<string, unknown>) => {
      const db = requireDb();
      await db
        .collection('billingTransactions')
        .doc(txId)
        .set(
          {
            ...data,
            createdAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
    },
    createCreditLog: async (id: string, data: Record<string, unknown>) => {
      const db = requireDb();
      await db.collection('creditLogs').doc(id).set({
        id,
        ...data,
        createdAt: FieldValue.serverTimestamp(),
      });
    },
    createEmailLog: async (data) => {
      const db = requireDb();
      const id = makeServerId('email');
      await db.collection('emailLogs').doc(id).set({
        id,
        uid: data.uid.slice(0, 128),
        toEmail: data.toEmail.slice(0, 160),
        type: data.type.slice(0, 60),
        provider: data.provider.slice(0, 60),
        status: data.status,
        errorMessage: (data.errorMessage || '').slice(0, 400),
        actorUid: data.actorUid.slice(0, 128),
        createdAt: FieldValue.serverTimestamp(),
      });
    },
    createAuditLog: async (data) => {
      const db = requireDb();
      const id = makeServerId('audit');
      await db.collection('adminAuditLogs').doc(id).set({
        id,
        action: data.action.slice(0, 80),
        actorUid: data.actorUid.slice(0, 128),
        actorEmail: data.actorEmail.slice(0, 160),
        targetUid: (data.targetUid || '').slice(0, 128),
        targetEmail: (data.targetEmail || '').slice(0, 160),
        reason: (data.reason || '').slice(0, 300),
        details: data.details.slice(0, 600),
        createdAt: FieldValue.serverTimestamp(),
      });
    },
    issueActivationToken: async (uid: string, email: string) => {
      const db = requireDb();
      const nowMs = Date.now();
      const expiresAtMs = nowMs + 24 * 60 * 60 * 1000;
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashActivationToken(rawToken);

      // Invalidate any prior pending tokens for this user
      const prevSnap = await db
        .collection('activationTokens')
        .where('uid', '==', uid)
        .where('used', '==', false)
        .limit(25)
        .get();
      if (!prevSnap.empty) {
        const batch = db.batch();
        for (const docSnap of prevSnap.docs) {
          batch.update(docSnap.ref, { used: true, usedAtMs: nowMs, revokedReason: 'superseded' });
        }
        await batch.commit();
      }

      await db.collection('activationTokens').doc(tokenHash).set({
        tokenHash,
        uid,
        email: email.toLowerCase(),
        purpose: 'account_activation',
        used: false,
        usedAtMs: 0,
        expiresAtMs,
        createdAt: FieldValue.serverTimestamp(),
      });

      return { rawToken, expiresAtMs };
    },
  };
}
