/**
 * BBL SOMITI — Central Security & Hardening Engine
 *
 * Implements:
 * 1. Salted SHA-256 hashing & migration of legacy plaintext admin credentials
 * 2. Brute-force login rate limiting & lockout (5 attempts -> 3 min lock)
 * 3. Tamper-evident signed session tokens + 30-min inactivity auto-logout
 * 4. Strict URL protocol sanitization (blocks javascript:, data:text/html, vbscript:)
 * 5. Safe image upload validation (blocks SVG scripts & oversized DoS payloads)
 * 6. Prototype-pollution & CSV formula injection guards
 */

export type PortalSessionView = 'DASHBOARD' | 'MEMBER_PORTAL' | 'PARTNER_PORTAL';

export interface SignedSessionPayload {
  view: PortalSessionView;
  actorId: string;
  staffUserId: string | null;
  issuedAt: number;
  expiresAt: number;
  lastActivity: number;
  sig: string;
}

const ADMIN_USER_KEY = 'bbl_admin_userid';
const ADMIN_PASS_LEGACY_KEY = 'bbl_admin_password';
const ADMIN_PASS_HASH_KEY = 'bbl_admin_password_hash';
const SESSION_TOKEN_KEY = 'bbl_session_signature_v1';
const DEVICE_SECRET_KEY = 'bbl_device_guard_v1';
const THROTTLE_STORAGE_KEY = 'bbl_login_throttle_v1';

const ADMIN_SALT = 'BBL_SOMITI_SUPER_ADMIN_SALT_2026_V2';
const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 hours max session
export const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 mins auto-logout
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 3 * 60 * 1000; // 3 minutes lockout

// Cryptographic SHA-256 digest with deterministic fallback
export async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const enc = new TextEncoder();
      const buf = await crypto.subtle.digest('SHA-256', enc.encode(input));
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below if WebCrypto unavailable
  }

  let h1 = 0x811c9dc5;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return (p1 + p2).repeat(4);
}

export async function hashAdminPassword(plainText: string): Promise<string> {
  return sha256Hex(`${plainText}::${ADMIN_SALT}`);
}

/**
 * Migrates any legacy plaintext `bbl_admin_password` into salted SHA-256 hash
 * and removes the plaintext key permanently.
 */
export async function ensureAdminCredentialsMigrated(): Promise<void> {
  try {
    const existingHash = localStorage.getItem(ADMIN_PASS_HASH_KEY);
    const legacyPlain = localStorage.getItem(ADMIN_PASS_LEGACY_KEY);

    if (legacyPlain) {
      if (!existingHash) {
        const hashed = await hashAdminPassword(legacyPlain);
        localStorage.setItem(ADMIN_PASS_HASH_KEY, hashed);
      }
      localStorage.removeItem(ADMIN_PASS_LEGACY_KEY);
    } else if (!existingHash) {
      // First-time bootstrap: store hash of default password cleanly
      const defaultHash = await hashAdminPassword('admin123');
      localStorage.setItem(ADMIN_PASS_HASH_KEY, defaultHash);
    }

    if (!localStorage.getItem(ADMIN_USER_KEY)) {
      localStorage.setItem(ADMIN_USER_KEY, 'admin');
    }
  } catch {
    // ignore storage errors
  }
}

export function getAdminUserId(): string {
  try {
    return localStorage.getItem(ADMIN_USER_KEY) || 'admin';
  } catch {
    return 'admin';
  }
}

export async function verifyAdminCredentials(userIdInput: string, passwordInput: string): Promise<boolean> {
  await ensureAdminCredentialsMigrated();
  const cleanId = userIdInput.trim().toLowerCase();
  const activeId = getAdminUserId().trim().toLowerCase();

  if (cleanId !== activeId) {
    return false;
  }

  try {
    const storedHash = localStorage.getItem(ADMIN_PASS_HASH_KEY);
    if (!storedHash) return false;
    const inputHash = await hashAdminPassword(passwordInput);
    return inputHash === storedHash;
  } catch {
    return false;
  }
}

export async function verifyAdminPasswordOnly(passwordInput: string): Promise<boolean> {
  await ensureAdminCredentialsMigrated();
  try {
    const storedHash = localStorage.getItem(ADMIN_PASS_HASH_KEY);
    if (!storedHash) return false;
    const inputHash = await hashAdminPassword(passwordInput);
    return inputHash === storedHash;
  } catch {
    return false;
  }
}

export async function updateAdminCredentials(newUserId: string, newPlainPassword?: string): Promise<void> {
  try {
    localStorage.setItem(ADMIN_USER_KEY, newUserId.trim());
    if (newPlainPassword && newPlainPassword.length >= 6) {
      const hashed = await hashAdminPassword(newPlainPassword);
      localStorage.setItem(ADMIN_PASS_HASH_KEY, hashed);
    }
    localStorage.removeItem(ADMIN_PASS_LEGACY_KEY);
  } catch {
    // ignore
  }
}

// ======================================================
// BRUTE-FORCE RATE LIMITER
// ======================================================
interface ThrottleRecord {
  failures: number;
  lockedUntil: number;
  lastAttempt: number;
}

function readThrottleMap(): Record<string, ThrottleRecord> {
  try {
    const raw = localStorage.getItem(THROTTLE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeThrottleMap(map: Record<string, ThrottleRecord>): void {
  try {
    localStorage.setItem(THROTTLE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function checkLoginThrottle(identifier: string): { allowed: boolean; remainingSeconds: number } {
  const key = (identifier || '__global__').trim().toLowerCase();
  const map = readThrottleMap();
  const rec = map[key];
  if (!rec) return { allowed: true, remainingSeconds: 0 };

  const now = Date.now();
  if (rec.lockedUntil > now) {
    return {
      allowed: false,
      remainingSeconds: Math.ceil((rec.lockedUntil - now) / 1000),
    };
  }
  return { allowed: true, remainingSeconds: 0 };
}

export function recordFailedLogin(identifier: string): { locked: boolean; remainingAttempts: number; remainingSeconds: number } {
  const key = (identifier || '__global__').trim().toLowerCase();
  const map = readThrottleMap();
  const now = Date.now();
  const prev = map[key];

  // Reset streak if older than 15 minutes
  const baseFailures = prev && now - prev.lastAttempt < 15 * 60 * 1000 ? prev.failures : 0;
  const nextFailures = baseFailures + 1;

  if (nextFailures >= MAX_FAILED_ATTEMPTS) {
    map[key] = {
      failures: nextFailures,
      lockedUntil: now + LOCKOUT_DURATION_MS,
      lastAttempt: now,
    };
    writeThrottleMap(map);
    return {
      locked: true,
      remainingAttempts: 0,
      remainingSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
    };
  }

  map[key] = {
    failures: nextFailures,
    lockedUntil: 0,
    lastAttempt: now,
  };
  writeThrottleMap(map);
  return {
    locked: false,
    remainingAttempts: MAX_FAILED_ATTEMPTS - nextFailures,
    remainingSeconds: 0,
  };
}

export function clearLoginThrottle(identifier: string): void {
  const key = (identifier || '__global__').trim().toLowerCase();
  const map = readThrottleMap();
  if (map[key]) {
    delete map[key];
    writeThrottleMap(map);
  }
}

// ======================================================
// SIGNED TAMPER-EVIDENT SESSION & AUTO-LOCK
// ======================================================
function getOrCreateDeviceSecret(): string {
  try {
    let secret = localStorage.getItem(DEVICE_SECRET_KEY);
    if (!secret) {
      const randBytes = new Uint8Array(16);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(randBytes);
        secret = Array.from(randBytes)
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      } else {
        secret = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      }
      localStorage.setItem(DEVICE_SECRET_KEY, secret);
    }
    return secret;
  } catch {
    return 'fallback_device_guard';
  }
}

async function computeSessionSig(
  view: PortalSessionView,
  actorId: string,
  staffUserId: string | null,
  issuedAt: number,
  expiresAt: number
): Promise<string> {
  const secret = getOrCreateDeviceSecret();
  return sha256Hex(`${view}|${actorId}|${staffUserId || ''}|${issuedAt}|${expiresAt}|${secret}`);
}

export async function createSignedSession(
  view: PortalSessionView,
  actorId: string,
  staffUserId: string | null = null
): Promise<void> {
  const now = Date.now();
  const expiresAt = now + SESSION_MAX_AGE_MS;
  const sig = await computeSessionSig(view, actorId, staffUserId, now, expiresAt);

  const payload: SignedSessionPayload = {
    view,
    actorId,
    staffUserId,
    issuedAt: now,
    expiresAt,
    lastActivity: now,
    sig,
  };

  try {
    // Clear any competing portal sessions first
    clearAllSessions();

    localStorage.setItem(SESSION_TOKEN_KEY, JSON.stringify(payload));
    localStorage.setItem('bbl_active_view', view);

    if (view === 'DASHBOARD') {
      localStorage.setItem('bbl_admin_logged_in', 'true');
      if (staffUserId) {
        localStorage.setItem('bbl_logged_staff_userid', staffUserId);
      }
    } else if (view === 'MEMBER_PORTAL') {
      localStorage.setItem('bbl_logged_member_id', actorId);
    } else if (view === 'PARTNER_PORTAL') {
      localStorage.setItem('bbl_logged_partner_id', actorId);
    }
  } catch {
    // ignore
  }
}

export async function verifyActiveSession(): Promise<{ valid: boolean; session?: SignedSessionPayload; reason?: 'EXPIRED' | 'IDLE' | 'TAMPERED' | 'NONE' }> {
  try {
    const raw = localStorage.getItem(SESSION_TOKEN_KEY);
    if (!raw) {
      return { valid: false, reason: 'NONE' };
    }
    const parsed = JSON.parse(raw) as SignedSessionPayload;
    if (!parsed || !parsed.sig || !parsed.view || !parsed.actorId) {
      clearAllSessions();
      return { valid: false, reason: 'TAMPERED' };
    }

    const now = Date.now();
    if (now > parsed.expiresAt) {
      clearAllSessions();
      return { valid: false, reason: 'EXPIRED' };
    }

    if (now - parsed.lastActivity > SESSION_IDLE_TIMEOUT_MS) {
      clearAllSessions();
      return { valid: false, reason: 'IDLE' };
    }

    const expectedSig = await computeSessionSig(
      parsed.view,
      parsed.actorId,
      parsed.staffUserId || null,
      parsed.issuedAt,
      parsed.expiresAt
    );

    if (expectedSig !== parsed.sig) {
      clearAllSessions();
      return { valid: false, reason: 'TAMPERED' };
    }

    // Verify localStorage portal markers match signed payload
    if (parsed.view === 'DASHBOARD') {
      if (localStorage.getItem('bbl_admin_logged_in') !== 'true') {
        clearAllSessions();
        return { valid: false, reason: 'TAMPERED' };
      }
      const staffKey = localStorage.getItem('bbl_logged_staff_userid') || null;
      if ((parsed.staffUserId || null) !== staffKey) {
        clearAllSessions();
        return { valid: false, reason: 'TAMPERED' };
      }
    } else if (parsed.view === 'MEMBER_PORTAL') {
      if (localStorage.getItem('bbl_logged_member_id') !== parsed.actorId) {
        clearAllSessions();
        return { valid: false, reason: 'TAMPERED' };
      }
    } else if (parsed.view === 'PARTNER_PORTAL') {
      if (localStorage.getItem('bbl_logged_partner_id') !== parsed.actorId) {
        clearAllSessions();
        return { valid: false, reason: 'TAMPERED' };
      }
    }

    return { valid: true, session: parsed };
  } catch {
    clearAllSessions();
    return { valid: false, reason: 'TAMPERED' };
  }
}

export function touchSessionActivity(): void {
  try {
    const raw = localStorage.getItem(SESSION_TOKEN_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as SignedSessionPayload;
    if (parsed && typeof parsed === 'object') {
      parsed.lastActivity = Date.now();
      localStorage.setItem(SESSION_TOKEN_KEY, JSON.stringify(parsed));
    }
  } catch {
    // ignore
  }
}

export function clearAllSessions(): void {
  try {
    localStorage.removeItem(SESSION_TOKEN_KEY);
    localStorage.removeItem('bbl_admin_logged_in');
    localStorage.removeItem('bbl_logged_staff_userid');
    localStorage.removeItem('bbl_logged_member_id');
    localStorage.removeItem('bbl_logged_partner_id');
    localStorage.removeItem('bbl_active_view');
  } catch {
    // ignore
  }
}

// ======================================================
// XSS, URL, FILE UPLOAD & PROTOTYPE POLLUTION GUARDS
// ======================================================
export function sanitizeSafeUrl(url: string | undefined | null, fallback = '#'): string {
  if (!url) return fallback;
  const trimmed = String(url).trim();
  if (!trimmed) return fallback;

  // Allow relative local paths inside /assets/
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/')) {
    return trimmed;
  }

  // Allow strictly safe raster data URIs (blocks data:text/html and data:image/svg+xml XSS)
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === 'https:' || protocol === 'http:' || protocol === 'mailto:' || protocol === 'tel:') {
      return trimmed;
    }
    return fallback;
  } catch {
    // Handle bare domains entered by admin like facebook.com/page
    if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(trimmed)) {
      return `https://${trimmed}`;
    }
    return fallback;
  }
}

export function validateSafeImageFile(file: File): { valid: boolean; error?: string } {
  const ALLOWED_MIMES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
  const MAX_BYTES = 2 * 1024 * 1024; // 2 MB cap to prevent storage DoS

  if (!ALLOWED_MIMES.includes(file.type.toLowerCase())) {
    return {
      valid: false,
      error: 'নিরাপত্তার স্বার্থে শুধুমাত্র PNG, JPG, WEBP অথবা GIF ইমেজ আপলোড অনুমোদিত (SVG/HTML ফাইল নিষিদ্ধ)।',
    };
  }
  if (file.size > MAX_BYTES) {
    return {
      valid: false,
      error: 'ফাইলের আকার ২ মেগাবাইটের কম হতে হবে।',
    };
  }
  return { valid: true };
}

export function stripDangerousKeys<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripDangerousKeys(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(input as Record<string, any>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
        continue;
      }
      clean[k] = stripDangerousKeys(v);
    }
    return clean as T;
  }
  return input;
}

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
