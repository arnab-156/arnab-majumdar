import { NextResponse } from "next/server";

import {
  type ConciergeSessionPayload,
  GUEST_COOKIE_NAME,
  type GuestUsagePayload,
  OTP_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  getCookieOptions,
  getFreeQuestionLimit,
  getVerifiedQuestionLimit,
  getWindowCount,
  parseCookies,
  verifyPayload,
} from "../../../../lib/concierge-auth";
import { getClientIp } from "../../../../lib/turnstile";

export async function GET(request: Request) {
  const cookies = parseCookies(request.headers.get("cookie"));
  const ip = getClientIp(request) ?? "unknown";

  const freeLimit = getFreeQuestionLimit();
  const verifiedLimit = getVerifiedQuestionLimit();

  const guest = verifyPayload<GuestUsagePayload>(cookies[GUEST_COOKIE_NAME]);
  const ipFreeUsed = getWindowCount("guest-ip", ip);
  const freeUsed = Math.min(freeLimit, Math.max(guest?.used ?? 0, ipFreeUsed));
  const freeRemaining = Math.max(0, freeLimit - freeUsed);

  const session = verifyPayload<ConciergeSessionPayload>(cookies[SESSION_COOKIE_NAME]);
  if (!session) {
    return NextResponse.json({
      verified: false,
      identity: null,
      freeLimit,
      freeUsed,
      freeRemaining,
      verifiedLimit,
      verifiedUsed: 0,
      verifiedRemaining: verifiedLimit,
    });
  }

  const emailMemUsed = getWindowCount("verified-email", session.email);
  const verifiedUsed = Math.min(verifiedLimit, Math.max(session.used ?? 0, emailMemUsed));
  const verifiedRemaining = Math.max(0, verifiedLimit - verifiedUsed);

  return NextResponse.json({
    verified: true,
    identity: {
      name: session.name,
      email: session.email,
      ...(session.phone ? { phone: session.phone } : {}),
    },
    freeLimit,
    freeUsed,
    freeRemaining,
    verifiedLimit,
    verifiedUsed,
    verifiedRemaining,
  });
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", getCookieOptions(0));
  response.cookies.set(OTP_COOKIE_NAME, "", getCookieOptions(0));
  return response;
}
