import { NextResponse } from "next/server";

import {
  type ConciergeSessionPayload,
  OTP_CONFIRM_MAX_PER_WINDOW,
  OTP_CONFIRM_WINDOW_MS,
  OTP_COOKIE_NAME,
  OTP_MAX_ATTEMPTS,
  type OtpChallengePayload,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  getCookieOptions,
  getVerifiedQuestionLimit,
  getWindowCount,
  incrementWindowLimit,
  parseCookies,
  signPayload,
  verifyOtpCode,
  verifyPayload,
} from "../../../../../lib/concierge-auth";
import { getClientIp } from "../../../../../lib/turnstile";

type ConfirmBody = {
  code?: string;
};

export async function POST(request: Request) {
  let body: ConfirmBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed request." }, { status: 400 });
  }

  const code = (body.code ?? "").replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(code)) {
    return NextResponse.json(
      { error: "Please enter the 6-digit verification code from your email." },
      { status: 400 }
    );
  }

  const cookies = parseCookies(request.headers.get("cookie"));
  const challenge = verifyPayload<OtpChallengePayload>(cookies[OTP_COOKIE_NAME]);
  if (!challenge) {
    return NextResponse.json(
      { error: "Your verification code has expired. Please request a new code." },
      { status: 400 }
    );
  }

  const ipKey = getClientIp(request) ?? "unknown";
  const ipAttempt = incrementWindowLimit(
    "otp-confirm-ip",
    ipKey,
    OTP_CONFIRM_MAX_PER_WINDOW,
    OTP_CONFIRM_WINDOW_MS
  );
  const emailAttempt = incrementWindowLimit(
    "otp-confirm-email",
    challenge.email,
    OTP_CONFIRM_MAX_PER_WINDOW,
    OTP_CONFIRM_WINDOW_MS
  );
  if (!ipAttempt.allowed || !emailAttempt.allowed) {
    return NextResponse.json(
      { error: "Too many verification attempts. Please wait a few minutes and request a new code." },
      { status: 429 }
    );
  }

  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    const expired = NextResponse.json(
      { error: "Too many incorrect codes. Please request a fresh verification code." },
      { status: 400 }
    );
    expired.cookies.set(OTP_COOKIE_NAME, "", getCookieOptions(0));
    return expired;
  }

  const valid = verifyOtpCode(challenge.email, code, challenge.salt, challenge.codeHash);
  if (!valid) {
    const nextAttempts = challenge.attempts + 1;
    const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
    const failRes = NextResponse.json(
      {
        error:
          remaining > 0
            ? `That code didn't match. You have ${remaining} ${remaining === 1 ? "try" : "tries"} left.`
            : "Too many incorrect codes. Please request a fresh verification code.",
        attemptsRemaining: remaining,
      },
      { status: 400 }
    );

    if (remaining === 0) {
      failRes.cookies.set(OTP_COOKIE_NAME, "", getCookieOptions(0));
    } else {
      const remainingSeconds = Math.max(1, Math.floor((challenge.exp - Date.now()) / 1000));
      failRes.cookies.set(
        OTP_COOKIE_NAME,
        signPayload<OtpChallengePayload>({ ...challenge, attempts: nextAttempts }),
        getCookieOptions(remainingSeconds)
      );
    }
    return failRes;
  }

  const verifiedLimit = getVerifiedQuestionLimit();
  const existingEmailUsed = getWindowCount("verified-email", challenge.email);
  const verifiedUsed = Math.min(verifiedLimit, existingEmailUsed);
  const verifiedRemaining = Math.max(0, verifiedLimit - verifiedUsed);

  const session: ConciergeSessionPayload = {
    email: challenge.email,
    name: challenge.name,
    ...(challenge.phone ? { phone: challenge.phone } : {}),
    verifiedAt: Date.now(),
    used: verifiedUsed,
    limit: verifiedLimit,
    exp: Date.now() + SESSION_TTL_MS,
  };

  console.info(
    "[concierge:verified]",
    JSON.stringify({
      email: challenge.email,
      name: challenge.name,
      hasPhone: Boolean(challenge.phone),
      ip: ipKey,
      existingUsed: verifiedUsed,
    })
  );

  const response = NextResponse.json({
    ok: true,
    identity: {
      name: session.name,
      email: session.email,
      ...(session.phone ? { phone: session.phone } : {}),
    },
    verifiedLimit,
    verifiedUsed,
    verifiedRemaining,
  });

  response.cookies.set(
    SESSION_COOKIE_NAME,
    signPayload(session),
    getCookieOptions(Math.floor(SESSION_TTL_MS / 1000))
  );
  response.cookies.set(OTP_COOKIE_NAME, "", getCookieOptions(0));
  return response;
}
