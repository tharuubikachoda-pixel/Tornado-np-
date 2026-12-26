import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const ADMIN_EMAIL = 'rc0470638@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  { experimentalAutoDetectLongPolling: true },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function isAuthorizedAdmin(email?: string | null, emailVerified?: boolean | null): boolean {
  return Boolean(emailVerified && email && email.toLowerCase() === ADMIN_EMAIL);
}

export function formatAuthError(error: unknown, fallback = 'Authentication failed.'): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  if (code === 'auth/network-request-failed' || msg.includes('auth/network-request-failed')) {
    return 'Network error while connecting to Google Auth. Check your internet connection or allow third-party cookies/popups and try again.';
  }
  if (code === 'auth/popup-blocked' || msg.includes('auth/popup-blocked')) {
    return 'Sign-in popup was blocked by your browser. Please allow popups for this site and retry.';
  }
  if (code === 'auth/popup-closed-by-user' || msg.includes('auth/popup-closed-by-user')) {
    return 'Sign-in popup was closed before completing login.';
  }
  if (code === 'auth/invalid-phone-number' || msg.includes('auth/invalid-phone-number')) {
    return 'Enter a valid mobile number with country code (e.g. +977 98XXXXXXXX).';
  }
  if (code === 'auth/invalid-verification-code' || msg.includes('auth/invalid-verification-code')) {
    return 'Invalid OTP code. Please check the 6-digit SMS code and try again.';
  }
  if (code === 'auth/code-expired' || msg.includes('auth/code-expired')) {
    return 'OTP code has expired. Tap Resend OTP to get a new code.';
  }
  if (code === 'auth/too-many-requests' || msg.includes('auth/too-many-requests')) {
    return 'Too many OTP attempts. Please wait a minute before trying again.';
  }
  if (code === 'auth/operation-not-allowed' || msg.includes('auth/operation-not-allowed')) {
    return 'Mobile OTP sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Phone). Please enable Phone auth or sign in with Google.';
  }
  if (code === 'auth/captcha-check-failed' || msg.includes('auth/captcha-check-failed')) {
    return 'Security verification (reCAPTCHA) failed. Refresh the page and retry.';
  }
  if (code === 'auth/quota-exceeded' || msg.includes('auth/quota-exceeded')) {
    return 'Daily SMS OTP quota reached. Please sign in with Google or try again later.';
  }
  return msg || fallback;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export const FIRESTORE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;

let quotaBlocked = false;
const quotaListeners = new Set<(blocked: boolean) => void>();

export function isQuotaExceededError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  return (
    code === 'resource-exhausted' ||
    msg.includes('quota limit exceeded') ||
    msg.includes('quota exceeded') ||
    msg.includes('free daily read units') ||
    msg.includes('free daily write units') ||
    msg.includes('resource-exhausted')
  );
}

export function isQuotaBlocked(): boolean {
  return quotaBlocked;
}

export function subscribeQuotaExceeded(listener: (blocked: boolean) => void): () => void {
  quotaListeners.add(listener);
  listener(quotaBlocked);
  return () => {
    quotaListeners.delete(listener);
  };
}

export function markQuotaExceeded(path?: string | null): void {
  if (!quotaBlocked) {
    quotaBlocked = true;
    console.warn(
      `Firestore daily free-tier quota exceeded${path ? ` (first hit at ${path})` : ''}. Running on cached/default data until quota resets at midnight Pacific. Upgrade: ${FIRESTORE_UPGRADE_URL}`
    );
    for (const listener of quotaListeners) listener(true);
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  if (isQuotaExceededError(error)) {
    markQuotaExceeded(path);
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function handleListenerError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  if (isQuotaExceededError(error)) {
    markQuotaExceeded(path);
    return;
  }
  const msg = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  if (
    msg.includes('network-request-failed') ||
    msg.includes('the client is offline') ||
    msg.includes('unavailable')
  ) {
    console.warn(`Firestore temporarily unavailable (${operationType} ${path || ''}). Using cached/default data.`);
    return;
  }
  handleFirestoreError(error, operationType, path);
}

function hasValidConfig(): boolean {
  return Boolean(
    firebaseConfig.projectId &&
      firebaseConfig.projectId !== 'remixed-project-id' &&
      firebaseConfig.apiKey &&
      firebaseConfig.firestoreDatabaseId
  );
}

export async function testConnection(): Promise<boolean> {
  if (!hasValidConfig()) {
    console.error('Please check your Firebase configuration.');
    return false;
  }
  if (quotaBlocked) return false;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (isQuotaExceededError(error)) {
      markQuotaExceeded('test/connection');
      return false;
    }
    const message = error instanceof Error ? error.message : String(error);
    if (
      message.includes('the client is offline') ||
      message.includes('network-request-failed')
    ) {
      console.warn('Firestore operating in offline cache mode until network connectivity recovers.');
    }
    return false;
  }
}

export function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}
