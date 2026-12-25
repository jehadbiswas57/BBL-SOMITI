import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  EmailAuthProvider,
  reauthenticateWithCredential,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  onAuthStateChanged,
  signOut,
  updatePassword,
} from 'firebase/auth';
import { getFirestore, initializeFirestore, doc, getDocFromServer, setLogLevel } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
const FIRESTORE_DATABASE_ID =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-bblsomiti-90df15f4-4e3a-4efd-b57d-e2f2804cdef4';

function createFirestoreDb() {
  try {
    return initializeFirestore(
      app,
      {
        ignoreUndefinedProperties: true,
        experimentalAutoDetectLongPolling: true,
      },
      FIRESTORE_DATABASE_ID
    );
  } catch {
    return getFirestore(app, FIRESTORE_DATABASE_ID);
  }
}

export const db = createFirestoreDb();
try {
  setLogLevel('silent');
} catch {}
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const OFFICIAL_SOMITI_GMAIL = 'bblsomiti26info@gmail.com';
export const GMAIL_SEND_SCOPES = ['https://www.googleapis.com/auth/gmail.send'];
export const gmailProvider = new GoogleAuthProvider();
GMAIL_SEND_SCOPES.forEach((scope) => gmailProvider.addScope(scope));
gmailProvider.setCustomParameters({
  prompt: 'consent select_account',
  login_hint: OFFICIAL_SOMITI_GMAIL,
});

// Strict in-memory cache ONLY for Gmail OAuth access token (never localStorage / sessionStorage)
let cachedGmailAccessToken: string | null = null;
let cachedGmailSenderEmail: string | null = null;
let cachedGmailSenderName: string | null = null;
const gmailAuthListeners = new Set<() => void>();

function notifyGmailAuthListeners() {
  gmailAuthListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  });
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedGmailAccessToken = null;
    cachedGmailSenderEmail = null;
    cachedGmailSenderName = null;
    notifyGmailAuthListeners();
  }
});

export interface GmailAuthSession {
  connected: boolean;
  accessToken: string | null;
  senderEmail: string | null;
  senderName: string | null;
}

export function getGmailAuthSession(): GmailAuthSession {
  return {
    connected: Boolean(cachedGmailAccessToken),
    accessToken: cachedGmailAccessToken,
    senderEmail: cachedGmailSenderEmail,
    senderName: cachedGmailSenderName,
  };
}

export function subscribeGmailAuthSession(listener: () => void): () => void {
  gmailAuthListeners.add(listener);
  return () => {
    gmailAuthListeners.delete(listener);
  };
}

export function clearGmailAuthSession(): void {
  cachedGmailAccessToken = null;
  cachedGmailSenderEmail = null;
  cachedGmailSenderName = null;
  notifyGmailAuthListeners();
}

export async function connectGmailWithGoogle(preferredEmail = OFFICIAL_SOMITI_GMAIL): Promise<{
  success: boolean;
  accessToken?: string;
  senderEmail?: string;
  matchedOfficialEmail?: boolean;
  message: string;
}> {
  // Use an isolated secondary Firebase app so connecting bblsomiti26info@gmail.com
  // NEVER replaces or signs out the primary Super Admin session (auth.currentUser).
  const senderApp =
    getApps().find((a) => a.name === 'gmail-sender') ||
    initializeApp(firebaseConfig, 'gmail-sender');
  const senderAuth = getAuth(senderApp);

  try {
    const cleanHint = String(preferredEmail || OFFICIAL_SOMITI_GMAIL).trim();
    const provider = new GoogleAuthProvider();
    GMAIL_SEND_SCOPES.forEach((scope) => provider.addScope(scope));
    provider.setCustomParameters({
      prompt: 'consent select_account',
      ...(cleanHint ? { login_hint: cleanHint } : {}),
    });

    const result = await signInWithPopup(senderAuth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || null;
    if (!accessToken) {
      return {
        success: false,
        message: 'Gmail পাঠানোর অনুমতি টোকেন পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
      };
    }

    const connectedEmail = String(result.user.email || '').trim();
    const matchedOfficialEmail =
      connectedEmail.toLowerCase() === OFFICIAL_SOMITI_GMAIL.toLowerCase();

    cachedGmailAccessToken = accessToken;
    cachedGmailSenderEmail = connectedEmail || null;
    cachedGmailSenderName = result.user.displayName || 'BBL SOMITI';
    notifyGmailAuthListeners();

    return {
      success: true,
      accessToken,
      senderEmail: connectedEmail || undefined,
      matchedOfficialEmail,
      message: matchedOfficialEmail
        ? `অফিসিয়াল সমিতি Gmail (${connectedEmail}) সফলভাবে সংযুক্ত হয়েছে! আপনার অ্যাডমিন লগইন অক্ষত আছে।`
        : `Gmail (${connectedEmail || 'Google Account'}) সংযুক্ত হয়েছে। অফিসিয়াল অ্যাকাউন্ট (${OFFICIAL_SOMITI_GMAIL}) ব্যবহার করতে চাইলে "অ্যাকাউন্ট বদলান" বাটনে ক্লিক করুন।`,
    };
  } catch (err: any) {
    const code = String(err?.code || '');
    const msg =
      code === 'auth/popup-closed-by-user'
        ? 'Google অনুমতি উইন্ডোটি বন্ধ করা হয়েছে।'
        : code === 'auth/popup-blocked'
        ? 'ব্রাউজার পপ-আপ ব্লক করেছে। অনুগ্রহ করে পপ-আপ অনুমতি দিয়ে পুনরায় চেষ্টা করুন।'
        : err?.message || 'Gmail সংযোগ সম্পন্ন করা যায়নি।';
    return { success: false, message: msg };
  } finally {
    // Sign out the temporary secondary sender app so it never lingers or conflicts
    void signOut(senderAuth).catch(() => {});
  }
}

export function toPortalFirebasePassword(rawPassword: string): string {
  const clean = String(rawPassword || '');
  return clean.length >= 6 ? clean : `BBL#${clean}#2026`;
}

export function buildDeterministicPortalEmail(role: 'MEMBER' | 'PARTNER' | 'STAFF', targetId: string): string {
  const prefix = role === 'PARTNER' ? 'ptr' : role === 'MEMBER' ? 'mem' : 'stf';
  const cleanId = String(targetId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return `${prefix}_${cleanId || Date.now()}@portal.bblsomiti.app`;
}

export async function provisionPortalFirebaseAccount(
  portalEmail: string,
  rawPassword: string
): Promise<{ uid: string | null; authDisabled?: boolean; wrongCredentials?: boolean; error?: string }> {
  const secondaryApp =
    getApps().find((a) => a.name === 'portal-provisioning') ||
    initializeApp(firebaseConfig, 'portal-provisioning');
  const secondaryAuth = getAuth(secondaryApp);
  const fbPass = toPortalFirebasePassword(rawPassword);

  const attemptProvision = async (): Promise<{
    uid: string | null;
    authDisabled?: boolean;
    wrongCredentials?: boolean;
    error?: string;
  }> => {
    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, portalEmail, fbPass);
      return { uid: cred.user.uid };
    } catch (err: any) {
      if (err?.code === 'auth/email-already-in-use') {
        try {
          const signInCred = await signInWithEmailAndPassword(secondaryAuth, portalEmail, fbPass);
          return { uid: signInCred.user.uid };
        } catch (signInErr: any) {
          const isWrong =
            signInErr?.code === 'auth/wrong-password' ||
            signInErr?.code === 'auth/invalid-credential';
          return { uid: null, wrongCredentials: isWrong, error: signInErr?.code || signInErr?.message };
        }
      }
      if (err?.code === 'auth/operation-not-allowed') {
        return { uid: null, authDisabled: true, error: err?.code };
      }
      return { uid: null, error: err?.code || err?.message };
    } finally {
      void signOut(secondaryAuth).catch(() => {});
    }
  };

  let timerId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<{ uid: null; error: string }>((resolve) => {
    timerId = setTimeout(() => resolve({ uid: null, error: 'auth/timeout' }), 15000);
  });

  try {
    return await Promise.race([attemptProvision(), timeoutPromise]);
  } finally {
    if (timerId !== null) clearTimeout(timerId);
  }
}

export async function signInWithPortalPassword(
  portalEmail: string,
  rawPassword: string
): Promise<{
  uid: string | null;
  authDisabled?: boolean;
  wrongCredentials?: boolean;
  networkError?: boolean;
  rateLimited?: boolean;
  userDisabled?: boolean;
  error?: string;
  message?: string;
}> {
  try {
    const cred = await signInWithEmailAndPassword(auth, portalEmail, toPortalFirebasePassword(rawPassword));
    return { uid: cred.user.uid };
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'auth/operation-not-allowed') {
      return { uid: null, authDisabled: true, error: code };
    }
    if (code === 'auth/user-disabled') {
      return {
        uid: null,
        userDisabled: true,
        error: code,
        message: 'আপনার অ্যাকাউন্টটি সাময়িকভাবে নিষ্ক্রিয় করা হয়েছে। অনুগ্রহ করে অফিসের সাথে যোগাযোগ করুন।',
      };
    }
    if (code === 'auth/too-many-requests') {
      return {
        uid: null,
        rateLimited: true,
        error: code,
        message: 'একাধিকবার চেষ্টার কারণে সার্ভার সাময়িকভাবে বিরতি দিয়েছে। কয়েক মিনিট পর আবার চেষ্টা করুন।',
      };
    }
    if (code === 'auth/network-request-failed') {
      return {
        uid: null,
        networkError: true,
        error: code,
        message: 'ইন্টারনেট সংযোগ দুর্বল বা বিচ্ছিন্ন। নেট সংযোগ চালু রেখে পুনরায় চেষ্টা করুন।',
      };
    }
    if (
      code === 'auth/wrong-password' ||
      code === 'auth/invalid-credential' ||
      code === 'auth/user-not-found'
    ) {
      return { uid: null, wrongCredentials: true, error: code };
    }
    return { uid: null, error: code || err?.message };
  }
}

export async function updateCurrentPortalFirebasePassword(
  newRawPassword: string,
  currentRawPassword?: string
): Promise<{ ok: boolean; errorCode?: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, errorCode: 'NO_PASSWORD_USER' };
  const isPasswordUser = user.providerData.some((p) => p.providerId === 'password');
  if (!isPasswordUser || !user.email) return { ok: false, errorCode: 'NO_PASSWORD_USER' };
  try {
    if (currentRawPassword) {
      const cred = EmailAuthProvider.credential(user.email, toPortalFirebasePassword(currentRawPassword));
      await reauthenticateWithCredential(user, cred);
    }
    await updatePassword(user, toPortalFirebasePassword(newRawPassword));
    return { ok: true };
  } catch (err: any) {
    return { ok: false, errorCode: String(err?.code || err?.message || 'UPDATE_FAILED') };
  }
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
    providerInfo: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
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

async function verifyFirestoreEndpointReachable(): Promise<'VALID' | 'CONFIG_ERROR' | 'OFFLINE'> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'OFFLINE';
  }
  const dbId = encodeURIComponent(FIRESTORE_DATABASE_ID || '(default)');
  const projectId = encodeURIComponent(firebaseConfig.projectId);
  const apiKey = encodeURIComponent(firebaseConfig.apiKey);
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/test/connection?key=${apiKey}`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (res.status === 200) return 'VALID';
    if (res.status === 404) {
      const body = await res.json().catch(() => null);
      const msg = String(body?.error?.message || '');
      if (msg.includes('/documents/test/connection')) {
        return 'VALID';
      }
      return 'CONFIG_ERROR';
    }
    if (res.status === 400 || res.status === 403) {
      return 'CONFIG_ERROR';
    }
    return 'OFFLINE';
  } catch {
    return 'OFFLINE';
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
}

let connectionTestScheduled = false;

async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => void testConnection(), { once: true });
    }
    return;
  }

  const preflight = await verifyFirestoreEndpointReachable();
  if (preflight === 'OFFLINE') {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => void testConnection(), { once: true });
    }
    return;
  }
  if (preflight === 'CONFIG_ERROR') {
    console.error('Please check your Firebase configuration.');
    return;
  }

  setLogLevel('silent');
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      const probe = await verifyFirestoreEndpointReachable();
      if (probe === 'OFFLINE') {
        if (typeof window !== 'undefined') {
          window.addEventListener('online', () => void testConnection(), { once: true });
        }
        return;
      }
      if (probe === 'CONFIG_ERROR') {
        console.error('Please check your Firebase configuration.');
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 3000));
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (retryError) {
        if (retryError instanceof Error && retryError.message.includes('the client is offline')) {
          const retryProbe = await verifyFirestoreEndpointReachable();
          if (retryProbe === 'CONFIG_ERROR') {
            console.error('Please check your Firebase configuration.');
          }
        }
      }
    }
  } finally {
    try {
      setLogLevel('silent');
    } catch {}
  }
}

function scheduleConnectionTest() {
  if (connectionTestScheduled) return;
  connectionTestScheduled = true;

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    void testConnection();
    return;
  }

  let started = false;
  const runOnce = () => {
    if (started) return;
    started = true;
    window.setTimeout(() => void testConnection(), 800);
  };

  if (document.readyState === 'complete') {
    runOnce();
  } else {
    window.addEventListener('load', runOnce, { once: true });
    window.setTimeout(runOnce, 3000);
  }
}

scheduleConnectionTest();
