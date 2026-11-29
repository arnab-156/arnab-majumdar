import { NextResponse } from "next/server";
import { Resend } from "resend";

import {
  OTP_COOKIE_NAME,
  OTP_SEND_MAX_PER_WINDOW,
  OTP_SEND_WINDOW_MS,
  OTP_TTL_MS,
  type OtpChallengePayload,
  escapeHtml,
  generateOtpCode,
  generateSalt,
  getCookieOptions,
  hashOtpCode,
  incrementWindowLimit,
  isValidEmail,
  isValidPhone,
  maskEmail,
  normalizeEmail,
  signPayload,
} from "../../../../../lib/concierge-auth";
import { getClientIp, isTurnstileConfigured, verifyTurnstile } from "../../../../../lib/turnstile";

type StartBody = {
  name?: string;
  email?: string;
  phone?: string;
  token?: string;
  /** Honeypot field */
  company?: string;
};

export async function POST(request: Request) {
  let body: StartBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed request." }, { status: 400 });
  }

  // Silently ignore bots that fill the honeypot without spending Resend credits.
  if (body.company) {
    return NextResponse.json({ ok: true, maskedEmail: "your email", expiresInSeconds: 600 });
  }

  const name = (body.name ?? "").trim();
  const emailRaw = (body.email ?? "").trim();
  const phone = (body.phone ?? "").trim();
  const token = (body.token ?? "").trim();

  if (!name || name.length > 120) {
    return NextResponse.json({ error: "Please enter your name." }, { status: 400 });
  }
  if (!emailRaw || !isValidEmail(emailRaw)) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }
  if (phone && !isValidPhone(phone)) {
    return NextResponse.json(
      { error: "Please enter a valid phone number, or leave it blank." },
      { status: 400 }
    );
  }

  const email = normalizeEmail(emailRaw);
  const ip = getClientIp(request);
  const ipKey = ip ?? "unknown";

  // Verify Turnstile whenever configured or in production to stop automated OTP spam.
  if (isTurnstileConfigured() || process.env.NODE_ENV === "production") {
    if (!token) {
      return NextResponse.json(
        { error: "Please complete the verification check before requesting a code." },
        { status: 400 }
      );
    }
    const check = await verifyTurnstile(token, ip);
    if (!check.ok) {
      return NextResponse.json({ error: check.reason }, { status: 400 });
    }
  }

  // Rate-limit OTP email sends per IP and per email address.
  const ipLimit = incrementWindowLimit("otp-send-ip", ipKey, OTP_SEND_MAX_PER_WINDOW, OTP_SEND_WINDOW_MS);
  const emailLimit = incrementWindowLimit(
    "otp-send-email",
    email,
    OTP_SEND_MAX_PER_WINDOW,
    OTP_SEND_WINDOW_MS
  );
  if (!ipLimit.allowed || !emailLimit.allowed) {
    const retryAfter = Math.max(ipLimit.retryAfterSeconds, emailLimit.retryAfterSeconds);
    return NextResponse.json(
      {
        error: "Too many verification codes requested. Please wait a few minutes before trying again.",
        retryAfterSeconds: retryAfter,
      },
      { status: 429 }
    );
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.CONTACT_FROM_EMAIL;
  if (!apiKey || !from) {
    console.error("Concierge verification is missing RESEND_API_KEY or CONTACT_FROM_EMAIL.");
    return NextResponse.json(
      { error: "Email verification is not configured yet. Please use the Message Form or Calendar slide." },
      { status: 500 }
    );
  }

  const code = generateOtpCode();
  const salt = generateSalt();
  const codeHash = hashOtpCode(email, code, salt);

  const challenge: OtpChallengePayload = {
    email,
    name,
    ...(phone ? { phone } : {}),
    salt,
    codeHash,
    attempts: 0,
    exp: Date.now() + OTP_TTL_MS,
  };

  const resend = new Resend(apiKey);
  try {
    const { error } = await resend.emails.send({
      from,
      to: email,
      subject: `Your verification code: ${code} — Agador (arnabmajumdar.com)`,
      text: [
        `Hi ${name},`,
        "",
        `Your 6-digit verification code to continue chatting with Agador on arnabmajumdar.com is:`,
        "",
        `    ${code}`,
        "",
        "This code expires in 10 minutes.",
        "If you did not request this code, you can safely ignore this email.",
      ].join("\n"),
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#17181a;max-width:480px">
          <p style="font-size:12px;letter-spacing:0.22em;text-transform:uppercase;color:#263c68;margin:0 0 8px">
            arnabmajumdar.com &middot; Agador Concierge
          </p>
          <p>Hi ${escapeHtml(name)},</p>
          <p>Enter this 6-digit verification code to confirm your email and continue chatting with Agador:</p>
          <div style="margin:20px 0;padding:16px 20px;border-radius:12px;background:#efeee9;border:1px solid #d4d2c8;text-align:center">
            <span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:28px;font-weight:700;letter-spacing:0.28em;color:#263c68">
              ${escapeHtml(code)}
            </span>
          </div>
          <p style="font-size:13px;color:#555">This code expires in 10 minutes. If you didn&rsquo;t request it, you can safely ignore this email.</p>
        </div>
      `,
    });

    if (error) {
      console.error("Resend rejected concierge verification email:", error);
      return NextResponse.json(
        { error: "Could not send the verification email. Please check your address and try again." },
        { status: 502 }
      );
    }
  } catch (err) {
    console.error("Concierge verification email failed:", err);
    return NextResponse.json(
      { error: "Something went wrong sending your verification code. Please try again." },
      { status: 500 }
    );
  }

  console.info(
    "[concierge:verify-start]",
    JSON.stringify({ email, hasPhone: Boolean(phone), ip: ipKey })
  );

  const response = NextResponse.json({
    ok: true,
    maskedEmail: maskEmail(email),
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
  });
  response.cookies.set(
    OTP_COOKIE_NAME,
    signPayload(challenge),
    getCookieOptions(Math.floor(OTP_TTL_MS / 1000))
  );
  return response;
}
