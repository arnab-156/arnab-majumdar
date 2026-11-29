export function getClientIp(request: Request): string | null {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    null
  );
}

export function isTurnstileConfigured(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET ?? process.env.TURNSTILE_SECRET_KEY);
}

export async function verifyTurnstile(token: string, ip: string | null) {
  // TURNSTILE_SECRET is the name already in use; the _KEY spelling is accepted
  // so either convention works.
  const secret = process.env.TURNSTILE_SECRET ?? process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    return { ok: false as const, reason: "Turnstile is not configured on the server." };
  }

  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);

  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
    });
    const data = (await res.json()) as {
      success: boolean;
      hostname?: string;
      "error-codes"?: string[];
    };

    if (!data.success) {
      // Cloudflare itself refused the token — usually because the host is not
      // in the widget's domain list in the Turnstile dashboard.
      console.error(
        `Turnstile rejected the token (host: ${data.hostname ?? "unknown"}, codes: ${(data["error-codes"] ?? []).join(", ") || "none"})`
      );
      return { ok: false as const, reason: "That verification did not check out. Please try again." };
    }

    // Cloudflare reports which host solved the challenge. Pinning it stops a
    // token minted on someone else's site from being spent against this one.
    // Entries may be exact ("example.com") or a wildcard ("*.vercel.app"),
    // which matters because Vercel gives every deployment a brand new hostname.
    const allowed = (process.env.TURNSTILE_HOSTNAMES ?? "")
      .split(",")
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean);

    const host = data.hostname?.toLowerCase();
    const permitted =
      !allowed.length ||
      !host ||
      allowed.some((entry) =>
        entry.startsWith("*.")
          ? host === entry.slice(2) || host.endsWith(entry.slice(1))
          : host === entry
      );

    if (!permitted) {
      console.error(
        `Turnstile solved on unexpected host: ${host}. TURNSTILE_HOSTNAMES allows: ${allowed.join(", ")}`
      );
      return { ok: false as const, reason: "That verification did not check out. Please try again." };
    }

    return { ok: true as const };
  } catch {
    return { ok: false as const, reason: "Could not reach the verification service." };
  }
}
