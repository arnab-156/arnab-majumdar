import crypto from "crypto";

export const OTP_COOKIE_NAME = "agador_otp";
export const SESSION_COOKIE_NAME = "agador_session";
export const GUEST_COOKIE_NAME = "agador_guest";

export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_MAX_ATTEMPTS = 5;
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const GUEST_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export const OTP_SEND_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const OTP_SEND_MAX_PER_WINDOW = 3;
export const OTP_CONFIRM_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const OTP_CONFIRM_MAX_PER_WINDOW = 6;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getFreeQuestionLimit(): number {
  return parsePositiveInt(process.env.CONCIERGE_FREE_LIMIT, 2);
}

export function getVerifiedQuestionLimit(): number {
  return parsePositiveInt(process.env.CONCIERGE_VERIFIED_LIMIT, 12);
}

export type OtpChallengePayload = {
  email: string;
  name: string;
  phone?: string;
  salt: string;
  codeHash: string;
  attempts: number;
  exp: number;
};

export type ConciergeSessionPayload = {
  email: string;
  name: string;
  phone?: string;
  verifiedAt: number;
  used: number;
  limit: number;
  exp: number;
};

export type GuestUsagePayload = {
  used: number;
  exp: number;
};

type WindowEntry = {
  count: number;
  resetAt: number;
};

const globalForConcierge = globalThis as unknown as {
  __agadorRateLimits?: Map<string, WindowEntry>;
  __agadorFallbackSecret?: string;
};

function getRateLimitMap(): Map<string, WindowEntry> {
  if (!globalForConcierge.__agadorRateLimits) {
    globalForConcierge.__agadorRateLimits = new Map<string, WindowEntry>();
  }
  return globalForConcierge.__agadorRateLimits;
}

export function resetRateLimitStores(): void {
  getRateLimitMap().clear();
}

function getSigningSecret(): string {
  const dedicated = process.env.CONCIERGE_SESSION_SECRET?.trim();
  if (dedicated) return dedicated;

  // Deterministic fallback derived from existing server-only secrets so deploys
  // work out of the box even before a dedicated CONCIERGE_SESSION_SECRET is added.
  const seed =
    process.env.RESEND_API_KEY?.trim() ||
    process.env.TURNSTILE_SECRET?.trim() ||
    process.env.TURNSTILE_SECRET_KEY?.trim() ||
    process.env.GROQ_API_KEY?.trim();

  if (seed) {
    return crypto.createHash("sha256").update(`agador-concierge-v1:${seed}`).digest("hex");
  }

  // Ephemeral random secret for local development without env vars.
  if (!globalForConcierge.__agadorFallbackSecret) {
    globalForConcierge.__agadorFallbackSecret = crypto.randomBytes(32).toString("hex");
  }
  return globalForConcierge.__agadorFallbackSecret;
}

function hmacBase64Url(input: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(input).digest("base64url");
}

export function signPayload<T extends { exp: number }>(payload: T): string {
  const secret = getSigningSecret();
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = hmacBase64Url(encoded, secret);
  return `${encoded}.${sig}`;
}

export function verifyPayload<T extends { exp: number }>(token: string | undefined | null): T | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const secret = getSigningSecret();
  const expectedSig = hmacBase64Url(encoded, secret);

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as T;
    if (!parsed || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function generateSalt(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function hashOtpCode(email: string, code: string, salt: string): string {
  const secret = getSigningSecret();
  return crypto
    .createHmac("sha256", secret)
    .update(`${normalizeEmail(email)}:${code.trim()}:${salt}`)
    .digest("hex");
}

export function verifyOtpCode(
  email: string,
  code: string,
  salt: string,
  expectedHash: string
): boolean {
  const computed = hashOtpCode(email, code, salt);
  const a = Buffer.from(computed, "utf8");
  const b = Buffer.from(expectedHash, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return normalized.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

export function isValidPhone(phone: string): boolean {
  const trimmed = phone.trim();
  if (!trimmed) return true; // optional
  if (trimmed.length < 7 || trimmed.length > 25) return false;
  if (!/^[0-9+\-().\s]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

export function maskEmail(email: string): string {
  const normalized = normalizeEmail(email);
  const [local, domain] = normalized.split("@");
  if (!local || !domain) return normalized;
  if (local.length <= 2) return `${local[0] ?? "*"}*@${domain}`;
  return `${local.slice(0, 2)}${"*".repeat(Math.min(4, Math.max(2, local.length - 2)))}@${domain}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(value);
      } catch {
        out[key] = value;
      }
    }
  }
  return out;
}

export function getCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

function pruneExpiredEntries(store: Map<string, WindowEntry>, now: number) {
  if (store.size < 2000) return;
  store.forEach((entry, key) => {
    if (entry.resetAt <= now) {
      store.delete(key);
    }
  });
}

export function getWindowCount(namespace: string, key: string): number {
  const store = getRateLimitMap();
  const fullKey = `${namespace}:${key}`;
  const now = Date.now();
  const existing = store.get(fullKey);
  if (!existing || existing.resetAt <= now) {
    if (existing) store.delete(fullKey);
    return 0;
  }
  return existing.count;
}

export function checkWindowLimit(
  namespace: string,
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; count: number; remaining: number; retryAfterSeconds: number } {
  const store = getRateLimitMap();
  const fullKey = `${namespace}:${key}`;
  const now = Date.now();
  const existing = store.get(fullKey);

  if (!existing || existing.resetAt <= now) {
    return {
      allowed: true,
      count: 0,
      remaining: limit,
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  const remaining = Math.max(0, limit - existing.count);
  return {
    allowed: existing.count < limit,
    count: existing.count,
    remaining,
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function incrementWindowLimit(
  namespace: string,
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; count: number; remaining: number; retryAfterSeconds: number } {
  const store = getRateLimitMap();
  const now = Date.now();
  pruneExpiredEntries(store, now);

  const fullKey = `${namespace}:${key}`;
  const existing = store.get(fullKey);

  if (!existing || existing.resetAt <= now) {
    const next: WindowEntry = { count: 1, resetAt: now + windowMs };
    store.set(fullKey, next);
    return {
      allowed: 1 <= limit,
      count: 1,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  existing.count += 1;
  store.set(fullKey, existing);
  return {
    allowed: existing.count <= limit,
    count: existing.count,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}
