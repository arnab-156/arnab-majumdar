import {
  checkWindowLimit,
  generateOtpCode,
  generateSalt,
  getWindowCount,
  hashOtpCode,
  incrementWindowLimit,
  isValidEmail,
  isValidPhone,
  maskEmail,
  parseCookies,
  resetRateLimitStores,
  signPayload,
  verifyOtpCode,
  verifyPayload,
} from "../concierge-auth";

describe("concierge-auth", () => {
  const originalSecret = process.env.CONCIERGE_SESSION_SECRET;

  beforeEach(() => {
    process.env.CONCIERGE_SESSION_SECRET = "test-concierge-secret-key-for-jest";
    resetRateLimitStores();
  });

  afterAll(() => {
    if (originalSecret === undefined) {
      delete process.env.CONCIERGE_SESSION_SECRET;
    } else {
      process.env.CONCIERGE_SESSION_SECRET = originalSecret;
    }
  });

  test("signs and verifies valid payloads and rejects tampering or expiry", () => {
    const token = signPayload({
      email: "visitor@example.com",
      name: "Alex",
      used: 1,
      exp: Date.now() + 60_000,
    });

    const verified = verifyPayload<{ email: string; name: string; used: number; exp: number }>(token);
    expect(verified).toMatchObject({ email: "visitor@example.com", name: "Alex", used: 1 });

    // Tampered payload
    const [b64, sig] = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ email: "attacker@example.com", name: "Alex", used: 0, exp: Date.now() + 60_000 })
    ).toString("base64url");
    expect(verifyPayload(`${tamperedPayload}.${sig}`)).toBeNull();

    // Tampered signature
    expect(verifyPayload(`${b64}.${sig.slice(0, -1)}X`)).toBeNull();

    // Expired payload
    const expiredToken = signPayload({ email: "old@example.com", exp: Date.now() - 1000 });
    expect(verifyPayload(expiredToken)).toBeNull();
  });

  test("generates 6-digit OTP codes and verifies hashes securely", () => {
    const code = generateOtpCode();
    expect(code).toMatch(/^\d{6}$/);

    const salt = generateSalt();
    const hash = hashOtpCode("Alice@Example.com", code, salt);

    expect(verifyOtpCode("alice@example.com", code, salt, hash)).toBe(true);
    expect(verifyOtpCode("alice@example.com", "000000", salt, hash)).toBe(false);
    expect(verifyOtpCode("bob@example.com", code, salt, hash)).toBe(false);
  });

  test("validates emails, optional phone numbers, masking, and cookie parsing", () => {
    expect(isValidEmail("person@company.org")).toBe(true);
    expect(isValidEmail("not-an-email")).toBe(false);

    expect(isValidPhone("")).toBe(true);
    expect(isValidPhone("+1 (555) 234-5678")).toBe(true);
    expect(isValidPhone("123")).toBe(false);
    expect(isValidPhone("abc-def-ghij")).toBe(false);

    expect(maskEmail("arnab@example.com")).toBe("ar***@example.com");
    expect(maskEmail("a@example.com")).toBe("a*@example.com");

    expect(parseCookies("agador_session=abc.123; other=hello%20world")).toEqual({
      agador_session: "abc.123",
      other: "hello world",
    });
  });

  test("enforces in-memory rate limit windows per key", () => {
    expect(getWindowCount("verified-email", "a@b.com")).toBe(0);
    expect(checkWindowLimit("verified-email", "a@b.com", 2, 60_000).allowed).toBe(true);

    expect(incrementWindowLimit("verified-email", "a@b.com", 2, 60_000)).toMatchObject({
      allowed: true,
      count: 1,
      remaining: 1,
    });
    expect(incrementWindowLimit("verified-email", "a@b.com", 2, 60_000)).toMatchObject({
      allowed: true,
      count: 2,
      remaining: 0,
    });
    expect(incrementWindowLimit("verified-email", "a@b.com", 2, 60_000)).toMatchObject({
      allowed: false,
      count: 3,
      remaining: 0,
    });

    // Different identity has independent quota
    expect(checkWindowLimit("verified-email", "other@b.com", 2, 60_000).allowed).toBe(true);
  });
});
