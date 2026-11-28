import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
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
    projectId: parsed.projectId,
    databaseId: parsed.firestoreDatabaseId || '(default)',
  };
}

async function main() {
  if (String(process.env.ADMIN_BOOTSTRAP_DISABLED || '').toLowerCase() === 'true') {
    console.error('[Bootstrap Admin] Bloqueado: ADMIN_BOOTSTRAP_DISABLED está ativo ("true").');
    process.exit(1);
  }

  const bootstrapEmail = String(process.env.ADMIN_BOOTSTRAP_EMAIL || '')
    .trim()
    .toLowerCase();

  if (!bootstrapEmail || !bootstrapEmail.includes('@')) {
    console.error(
      '[Bootstrap Admin] Erro: defina ADMIN_BOOTSTRAP_EMAIL com um e-mail válido no ambiente seguro antes de executar este script.'
    );
    process.exit(1);
  }

  const cfg = loadConfig();
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!getApps().length) {
    if (rawSa) {
      initializeApp({
        projectId: cfg.projectId,
        credential: cert(JSON.parse(rawSa)),
      });
    } else {
      initializeApp({ projectId: cfg.projectId });
    }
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
      '[Bootstrap Admin] Configuração inicial já concluída anteriormente. Para segurança, o bootstrap é único e não pode ser executado novamente.'
    );
    process.exit(1);
  }

  if (!existingAdminsSnap.empty) {
    console.error(
      '[Bootstrap Admin] Já existe ao menos um administrador registrado em /admins. O bootstrap inicial foi bloqueado.'
    );
    process.exit(1);
  }

  // 2. Localizar o usuário autenticado no Firebase Auth e exigir e-mail verificado
  let userRecord;
  try {
    userRecord = await adminAuth.getUserByEmail(bootstrapEmail);
  } catch (err) {
    console.error(
      `[Bootstrap Admin] Usuário não encontrado no Firebase Auth para ${bootstrapEmail}. Crie a conta primeiro pela tela autenticada e confirme o e-mail.`,
      err instanceof Error ? err.message : ''
    );
    process.exit(1);
  }

  if (!userRecord.emailVerified) {
    console.error(
      `[Bootstrap Admin] O e-mail ${bootstrapEmail} ainda não foi verificado no Firebase Auth. Confirme o e-mail antes de conceder ADMIN.`
    );
    process.exit(1);
  }

  const uid = userRecord.uid;
  const userRef = db.collection('users').doc(uid);
  const adminRef = db.collection('admins').doc(uid);
  const auditId = `audit_bootstrap_${Date.now()}`;
  const auditRef = db.collection('adminAuditLogs').doc(auditId);

  // 3. Aplicar registro em transação atômica e gravar trilha de auditoria
  await db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    const currentSettingsSnap = await tx.get(
      db.collection('platformSettings').doc('global')
    );
    const defaultLimit = Number(currentSettingsSnap.data()?.defaultGenerationLimit || 50);

    tx.set(adminRef, {
      uid,
      email: bootstrapEmail,
      grantedBy: 'cli-bootstrap-script',
      grantedAt: FieldValue.serverTimestamp(),
    });

    if (userSnap.exists) {
      tx.update(userRef, {
        role: 'admin',
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      tx.set(userRef, {
        uid,
        email: bootstrapEmail,
        displayName: (userRecord.displayName || bootstrapEmail.split('@')[0] || 'Admin').slice(0, 120),
        role: 'admin',
        accountStatus: 'ativo',
        planTier: 'mensal',
        planStatus: 'pendente_pagamento',
        accessType: 'nenhum',
        courtesyActive: false,
        courtesyExpiresAtMs: 0,
        caktoStatus: 'none',
        planExpiresAtMs: 0,
        generationsUsed: 0,
        generationLimit: defaultLimit,
        billingProvider: 'cakto',
        lastCycleId: '',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    tx.set(lockRef, {
      completed: true,
      adminUid: uid,
      email: bootstrapEmail,
      completedAt: FieldValue.serverTimestamp(),
    });

    tx.set(auditRef, {
      id: auditId,
      action: 'ADMIN_BOOTSTRAP_GRANTED',
      actorUid: uid,
      actorEmail: bootstrapEmail,
      targetUid: uid,
      targetEmail: bootstrapEmail,
      reason: 'Configuração inicial única via script seguro de backend',
      details: `Papel ADMIN atribuído ao UID ${uid} (${bootstrapEmail}) após verificação de e-mail.`,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  // 4. Sincronizar custom claim no Firebase Auth (opcional e complementar ao /admins/{uid})
  try {
    await adminAuth.setCustomUserClaims(uid, { role: 'ADMIN' });
  } catch (claimErr) {
    console.warn(
      '[Bootstrap Admin] Aviso: papel gravado no Firestore (/admins), mas não foi possível gravar custom claim no Auth:',
      claimErr instanceof Error ? claimErr.message : ''
    );
  }

  console.log('');
  console.log('===================================================================');
  console.log(`Sucesso! Papel ADMIN atribuído com segurança ao UID: ${uid}`);
  console.log(`E-mail verificado: ${bootstrapEmail}`);
  console.log('PRÓXIMO PASSO OBRIGATÓRIO DE SEGURANÇA:');
  console.log('  1. Remova ADMIN_BOOTSTRAP_EMAIL das variáveis de ambiente');
  console.log('  2. Defina ADMIN_BOOTSTRAP_DISABLED="true" no ambiente de produção');
  console.log('===================================================================');
}

main().catch((err) => {
  console.error('[Bootstrap Admin] Falha inesperada:', err);
  process.exit(1);
});
