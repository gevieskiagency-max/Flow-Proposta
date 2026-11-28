import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadConfig(): { projectId: string; databaseId: string } {
  const configPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('firebase-applet-config.json não encontrado na raiz do projeto.');
  }
  const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
  if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
    throw new Error('Firebase ainda não provisionado em firebase-applet-config.json.');
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID?.trim() || parsed.projectId.trim(),
    databaseId:
      process.env.FIREBASE_DATABASE_ID?.trim() ||
      parsed.firestoreDatabaseId ||
      '(default)',
  };
}

async function main() {
  if (String(process.env.ADMIN_BOOTSTRAP_DISABLED || '').toLowerCase() === 'true') {
    console.error('[Bootstrap SUPER_ADMIN] Bloqueado: ADMIN_BOOTSTRAP_DISABLED está ativo ("true").');
    process.exit(1);
  }

  const bootstrapUid = String(process.env.ADMIN_BOOTSTRAP_UID || '').trim();
  const bootstrapEmail = String(process.env.ADMIN_BOOTSTRAP_EMAIL || '')
    .trim()
    .toLowerCase();

  if (!bootstrapUid && (!bootstrapEmail || !bootstrapEmail.includes('@'))) {
    console.error(
      '[Bootstrap SUPER_ADMIN] Erro: defina ADMIN_BOOTSTRAP_UID (recomendado) e/ou ADMIN_BOOTSTRAP_EMAIL no ambiente seguro do servidor antes de executar.'
    );
    process.exit(1);
  }

  if (bootstrapUid && !/^[a-zA-Z0-9_-]{6,128}$/.test(bootstrapUid)) {
    console.error('[Bootstrap SUPER_ADMIN] Erro: ADMIN_BOOTSTRAP_UID possui formato inválido.');
    process.exit(1);
  }

  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!rawSa) {
    console.error(
      '[Bootstrap SUPER_ADMIN] Erro: FIREBASE_SERVICE_ACCOUNT_JSON é obrigatório para gravar custom claim role="SUPER_ADMIN" no Firebase Auth.'
    );
    process.exit(1);
  }

  const cfg = loadConfig();
  if (!getApps().length) {
    initializeApp({
      projectId: cfg.projectId,
      credential: cert(JSON.parse(rawSa)),
    });
  } else {
    getApp();
  }

  const adminAuth = getAuth();
  const db = getFirestore(getApp(), cfg.databaseId);

  // 1. Verificar trava de uso único (idempotência + proteção contra reuso)
  const lockRef = db.collection('platformSettings').doc('adminBootstrap');
  const [lockSnap, existingAdminsSnap] = await Promise.all([
    lockRef.get(),
    db.collection('admins').limit(1).get(),
  ]);

  if (lockSnap.exists && lockSnap.data()?.completed === true) {
    console.error(
      '[Bootstrap SUPER_ADMIN] Configuração inicial já concluída anteriormente. Por segurança, o bootstrap é único e não pode ser executado novamente.'
    );
    process.exit(1);
  }

  if (!existingAdminsSnap.empty) {
    console.error(
      '[Bootstrap SUPER_ADMIN] Já existe ao menos um administrador registrado em /admins. O bootstrap inicial foi bloqueado.'
    );
    process.exit(1);
  }

  // 2. Localizar o usuário autorizado no Firebase Auth e validar posse/verificação
  let userRecord: UserRecord;
  try {
    userRecord = bootstrapUid
      ? await adminAuth.getUser(bootstrapUid)
      : await adminAuth.getUserByEmail(bootstrapEmail);
  } catch (err) {
    console.error(
      `[Bootstrap SUPER_ADMIN] Usuário não encontrado no Firebase Auth (${
        bootstrapUid ? `UID=${bootstrapUid}` : `e-mail=${bootstrapEmail}`
      }). Crie a conta primeiro via Firebase Auth e confirme o e-mail.`,
      err instanceof Error ? err.message : ''
    );
    process.exit(1);
  }

  const resolvedEmail = String(userRecord.email || '').trim().toLowerCase();
  if (!resolvedEmail) {
    console.error('[Bootstrap SUPER_ADMIN] A conta localizada no Firebase Auth não possui e-mail associado.');
    process.exit(1);
  }

  if (bootstrapEmail && resolvedEmail !== bootstrapEmail) {
    console.error(
      `[Bootstrap SUPER_ADMIN] Divergência de segurança: o UID ${userRecord.uid} pertence ao e-mail ${resolvedEmail}, diferente de ADMIN_BOOTSTRAP_EMAIL (${bootstrapEmail}).`
    );
    process.exit(1);
  }

  if (userRecord.disabled) {
    console.error(`[Bootstrap SUPER_ADMIN] A conta ${userRecord.uid} está desativada no Firebase Auth.`);
    process.exit(1);
  }

  if (!userRecord.emailVerified) {
    console.error(
      `[Bootstrap SUPER_ADMIN] O e-mail ${resolvedEmail} ainda não foi verificado no Firebase Auth. Confirme o e-mail antes de conceder SUPER_ADMIN.`
    );
    process.exit(1);
  }

  const uid = userRecord.uid;

  // 3. Atribuir Firebase Custom Claim autoritativa (role = 'SUPER_ADMIN')
  try {
    await adminAuth.setCustomUserClaims(uid, {
      ...(userRecord.customClaims || {}),
      role: 'SUPER_ADMIN',
    });
  } catch (claimErr) {
    console.error(
      '[Bootstrap SUPER_ADMIN] Falha crítica ao atribuir custom claim role="SUPER_ADMIN" no Firebase Auth:',
      claimErr instanceof Error ? claimErr.message : claimErr
    );
    process.exit(1);
  }

  const userRef = db.collection('users').doc(uid);
  const adminRef = db.collection('admins').doc(uid);
  const auditId = `audit_bootstrap_${Date.now()}`;
  const auditRef = db.collection('adminAuditLogs').doc(auditId);

  // 4. Sincronizar registro no Firestore em transação atômica com trilha de auditoria
  await db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    const currentSettingsSnap = await tx.get(
      db.collection('platformSettings').doc('global')
    );
    const defaultLimit = Number(currentSettingsSnap.data()?.defaultGenerationLimit || 50);

    tx.set(adminRef, {
      uid,
      email: resolvedEmail,
      role: 'SUPER_ADMIN',
      grantedBy: 'cli-bootstrap-script',
      grantedAt: FieldValue.serverTimestamp(),
    });

    if (userSnap.exists) {
      tx.update(userRef, {
        role: 'super_admin',
        accountActivated: true,
        inviteStatus: 'activated',
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      tx.set(userRef, {
        uid,
        email: resolvedEmail,
        displayName: (userRecord.displayName || resolvedEmail.split('@')[0] || 'Super Admin').slice(0, 120),
        role: 'super_admin',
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
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    tx.set(lockRef, {
      completed: true,
      adminUid: uid,
      email: resolvedEmail,
      role: 'SUPER_ADMIN',
      completedAt: FieldValue.serverTimestamp(),
    });

    tx.set(auditRef, {
      id: auditId,
      action: 'SUPER_ADMIN_BOOTSTRAP_GRANTED',
      actorUid: uid,
      actorEmail: resolvedEmail,
      targetUid: uid,
      targetEmail: resolvedEmail,
      reason: 'Configuração inicial única via script seguro de backend (Firebase Custom Claim SUPER_ADMIN)',
      details: `Custom claim SUPER_ADMIN atribuída ao UID ${uid} (${resolvedEmail}) após validação de e-mail verificado.`,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  console.log('');
  console.log('===================================================================');
  console.log(`Sucesso! Custom claim SUPER_ADMIN atribuída ao UID: ${uid}`);
  console.log(`E-mail verificado: ${resolvedEmail}`);
  console.log('PRÓXIMOS PASSOS OBRIGATÓRIOS:');
  console.log('  1. Remova ADMIN_BOOTSTRAP_UID e ADMIN_BOOTSTRAP_EMAIL do ambiente');
  console.log('  2. Defina ADMIN_BOOTSTRAP_DISABLED="true" no ambiente de produção');
  console.log('  3. Se o proprietário já estiver logado, faça logout e login em /admin/login');
  console.log('     (ou force getIdToken(true)) para renovar o token JWT com role=SUPER_ADMIN.');
  console.log('===================================================================');
}

main().catch((err) => {
  console.error('[Bootstrap SUPER_ADMIN] Falha inesperada:', err);
  process.exit(1);
});
