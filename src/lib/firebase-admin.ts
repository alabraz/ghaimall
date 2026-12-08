import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import {
  parseFirebaseServiceAccountEnv,
  resolveFirebaseAdminProjectId,
} from '../../server/utils/firebaseEnv.ts';

const serviceAccount = parseFirebaseServiceAccountEnv(process.env);
const resolvedProjectId = resolveFirebaseAdminProjectId(
  process.env,
  firebaseConfig.projectId,
  serviceAccount?.projectId,
);
const resolvedStorageBucket =
  process.env.FIREBASE_STORAGE_BUCKET?.trim() ||
  process.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() ||
  firebaseConfig.storageBucket;

if (!getApps().length) {
  if (serviceAccount) {
    initializeApp({
      credential: cert({
        projectId: resolvedProjectId,
        clientEmail: serviceAccount.clientEmail,
        privateKey: serviceAccount.privateKey,
      }),
      projectId: resolvedProjectId,
      storageBucket: resolvedStorageBucket,
    });
  } else {
    initializeApp({
      projectId: resolvedProjectId,
      storageBucket: resolvedStorageBucket,
    });
  }
}

export const adminAuth = getAuth();
export const firebaseProjectId = resolvedProjectId;
export const firebaseStorageBucket = resolvedStorageBucket;
export const hasExplicitServiceAccount = Boolean(serviceAccount || process.env.GOOGLE_APPLICATION_CREDENTIALS);

