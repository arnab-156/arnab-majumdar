"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type { AgentDraft, AgentLink, AgentResponsePayload } from "../api/agent/route";
import { heroOutlineButtonStyle, heroPrimaryButtonStyle } from "../utility/stylevariables";

type Turn = {
  role: "user" | "assistant";
  content: string;
  suggestedLinks?: AgentLink[];
  draft?: AgentDraft | null;
  recommendCalendar?: boolean;
};

type VerifiedIdentity = {
  name: string;
  email: string;
  phone?: string;
};

type SessionState = {
  verified: boolean;
  identity: VerifiedIdentity | null;
  freeLimit: number;
  freeRemaining: number;
  verifiedLimit: number;
  verifiedRemaining: number;
};

type VerifyStep = "details" | "code";

const STARTER_PROMPTS = [
  "How can Arnab help my business or organization?",
  "Tell me about his NYU Stern MBA & courses",
  "What is his retail tech & accessibility background?",
  "Help me draft a message to Arnab",
  "I'd like to schedule a meeting",
];

const inputClass =
  "mt-1.5 w-full rounded-xl border border-lotus-indigo/25 bg-white px-3.5 py-2.5 text-sm text-lotus-ink shadow-sm transition placeholder:text-lotus-ink/40 focus:outline-none focus:ring-2 focus:ring-lotus-indigo dark:bg-white/5 dark:text-lotus-paper dark:placeholder:text-lotus-paper/40";
const labelClass = "text-xs font-semibold text-lotus-ink/80 dark:text-lotus-paper/80";

export const AgentConcierge = ({
  siteKey,
  turnstileReady,
}: {
  siteKey?: string;
  turnstileReady?: boolean;
}) => {
  const [turns, setTurns] = useState<Turn[]>([
    {
      role: "assistant",
      content:
        "Hi! I'm Agador Spartacus, Arnab's Concierge. Ask me anything about his work in strategy, retail technology, WCAG accessibility, education, or his NYU Stern Executive MBA — or tell me what you're working on and I'll pre-fill the message form or slide you over to his calendar.",
      suggestedLinks: [
        { label: "Slide to Message Form", href: "#send-message" },
        { label: "Slide to Calendar", href: "#book-now" },
      ],
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const [session, setSession] = useState<SessionState>({
    verified: false,
    identity: null,
    freeLimit: 2,
    freeRemaining: 2,
    verifiedLimit: 12,
    verifiedRemaining: 12,
  });

  // Identity verification gate state
  const [showVerifyGate, setShowVerifyGate] = useState(false);
  const [verifyStep, setVerifyStep] = useState<VerifyStep>("details");
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [verifyName, setVerifyName] = useState("");
  const [verifyEmail, setVerifyEmail] = useState("");
  const [verifyPhone, setVerifyPhone] = useState("");
  const [verifyCompany, setVerifyCompany] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyError, setVerifyError] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");

  const widgetRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);

  // Hydrate current verification & quota status on mount
  useEffect(() => {
    let active = true;
    fetch("/api/agent/session")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setSession({
          verified: Boolean(data.verified),
          identity: data.identity ?? null,
          freeLimit: typeof data.freeLimit === "number" ? data.freeLimit : 2,
          freeRemaining: typeof data.freeRemaining === "number" ? data.freeRemaining : 2,
          verifiedLimit: typeof data.verifiedLimit === "number" ? data.verifiedLimit : 12,
          verifiedRemaining:
            typeof data.verifiedRemaining === "number" ? data.verifiedRemaining : 12,
        });
      })
      .catch(() => {
        // Non-blocking: defaults still apply and server enforces limits on POST /api/agent.
      });
    return () => {
      active = false;
    };
  }, []);

  // Mount Cloudflare Turnstile inside the verification gate when step === "details"
  const mountTurnstile = useCallback(() => {
    if (!siteKey || !widgetRef.current || !window.turnstile || widgetId.current) return;
    widgetId.current = window.turnstile.render(widgetRef.current, {
      sitekey: siteKey,
      callback: (value: string) => setTurnstileToken(value),
      "expired-callback": () => setTurnstileToken(""),
      "error-callback": () => setTurnstileToken(""),
      theme: "light",
    });
  }, [siteKey]);

  useEffect(() => {
    const canMount =
      showVerifyGate &&
      verifyStep === "details" &&
      Boolean(siteKey) &&
      (Boolean(turnstileReady) || (typeof window !== "undefined" && Boolean(window.turnstile)));

    if (canMount) {
      mountTurnstile();
    }

    return () => {
      if (widgetId.current && typeof window !== "undefined" && window.turnstile) {
        window.turnstile.remove(widgetId.current);
        widgetId.current = null;
      }
      setTurnstileToken("");
    };
  }, [showVerifyGate, verifyStep, siteKey, turnstileReady, mountTurnstile]);

  const goToSlideHash = (hash: string) => {
    window.dispatchEvent(
      new CustomEvent("arnab:contact-slide", {
        detail: { slug: hash.replace(/^#/, "") },
      })
    );
  };

  const applyDraftToForm = (draft?: AgentDraft | null) => {
    window.dispatchEvent(
      new CustomEvent("arnab:prefill-contact", {
        detail: {
          ...(draft ?? {}),
          ...(session.identity?.name ? { name: session.identity.name } : {}),
          ...(session.identity?.email ? { email: session.identity.email } : {}),
        },
      })
    );
    goToSlideHash("send-message");
  };

  const isRateLimited = session.verified && session.verifiedRemaining <= 0;

  const sendMessage = async (text: string, options?: { bypassLocalGate?: boolean }) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    if (!options?.bypassLocalGate) {
      if (!session.verified && session.freeRemaining <= 0) {
        setPendingQuestion(trimmed);
        setShowVerifyGate(true);
        setVerifyError("");
        return;
      }
      if (session.verified && session.verifiedRemaining <= 0) {
        return;
      }
    }

    const previousTurns = turns;
    const nextTurns: Turn[] = [...previousTurns, { role: "user", content: trimmed }];
    setTurns(nextTurns);
    setInput("");
    setLoading(true);

    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextTurns.map((t) => ({ role: t.role, content: t.content })),
        }),
      });

      const data = (await response.json()) as AgentResponsePayload;

      if (data.quota) {
        setSession((prev) => ({
          ...prev,
          verified: data.quota!.verified,
          freeLimit: data.quota!.freeLimit,
          freeRemaining: data.quota!.freeRemaining,
          verifiedLimit: data.quota!.verifiedLimit,
          verifiedRemaining: data.quota!.verifiedRemaining,
        }));
      }

      if (response.status === 403 && data.quota?.requiresVerification) {
        // Keep the visitor's question queued until they complete email verification.
        setTurns(previousTurns);
        setPendingQuestion(trimmed);
        setShowVerifyGate(true);
        setVerifyStep("details");
        setVerifyError("");
        return;
      }

      setTurns([
        ...nextTurns,
        {
          role: "assistant",
          content:
            data.reply ||
            "I'd be happy to help you connect with Arnab using the message form or calendar slides.",
          suggestedLinks: data.suggestedLinks,
          draft: data.draft,
          recommendCalendar: data.recommendCalendar,
        },
      ]);
    } catch {
      setTurns([
        ...nextTurns,
        {
          role: "assistant",
          content:
            "You can write to Arnab directly on the Message slide, or pick a live slot on his Calendar slide.",
          suggestedLinks: [
            { label: "Slide to Message Form", href: "#send-message" },
            { label: "Slide to Calendar", href: "#book-now" },
          ],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleRequestCode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setVerifyError("");
    setVerifyLoading(true);

    try {
      const response = await fetch("/api/agent/verify/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: verifyName,
          email: verifyEmail,
          phone: verifyPhone,
          company: verifyCompany,
          token: turnstileToken,
        }),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        maskedEmail?: string;
      };

      if (!response.ok || !data.ok) {
        setVerifyError(data.error ?? "Could not send your verification code. Please try again.");
        if (typeof window !== "undefined" && window.turnstile && widgetId.current) {
          window.turnstile.reset(widgetId.current);
          setTurnstileToken("");
        }
        return;
      }

      setMaskedEmail(data.maskedEmail || verifyEmail);
      setVerifyCode("");
      setVerifyStep("code");
    } catch {
      setVerifyError("Network error while sending the verification code. Please try again.");
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleConfirmCode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setVerifyError("");
    setVerifyLoading(true);

    try {
      const response = await fetch("/api/agent/verify/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: verifyCode }),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        identity?: VerifiedIdentity;
        verifiedLimit?: number;
        verifiedRemaining?: number;
      };

      if (!response.ok || !data.ok) {
        setVerifyError(data.error ?? "Verification failed. Please check the code and try again.");
        return;
      }

      const nextRemaining =
        typeof data.verifiedRemaining === "number" ? data.verifiedRemaining : session.verifiedLimit;

      setSession((prev) => ({
        ...prev,
        verified: true,
        identity: data.identity ?? null,
        freeRemaining: 0,
        verifiedLimit:
          typeof data.verifiedLimit === "number" ? data.verifiedLimit : prev.verifiedLimit,
        verifiedRemaining: nextRemaining,
      }));
      setShowVerifyGate(false);
      setVerifyCode("");
      setVerifyError("");

      const queued = pendingQuestion;
      setPendingQuestion(null);
      if (queued && nextRemaining > 0) {
        void sendMessage(queued, { bypassLocalGate: true });
      }
    } catch {
      setVerifyError("Network error while checking your code. Please try again.");
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleResetIdentity = async () => {
    try {
      await fetch("/api/agent/session", { method: "DELETE" });
    } catch {
      // Ignore network errors when clearing local state.
    }
    setSession((prev) => ({
      ...prev,
      verified: false,
      identity: null,
    }));
    setVerifyStep("details");
    setShowVerifyGate(false);
  };

  const badgeLabel = session.verified
    ? `Verified · ${session.verifiedRemaining} left`
    : session.freeRemaining > 0
      ? `Online · ${session.freeRemaining} free ${session.freeRemaining === 1 ? "question" : "questions"}`
      : "Verify to continue";

  return (
    <div className="mx-auto w-full max-w-2xl rounded-3xl border border-lotus-indigo/20 bg-lotus-paper p-6 text-left shadow-xl dark:border-lotus-paper/15 dark:bg-white/5 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full ring-2 ring-lotus-indigo/25">
            <Image src="/headshot.png" alt="" fill sizes="44px" className="object-cover" aria-hidden />
          </span>
          <div>
            <p className="text-xs uppercase tracking-[0.28em] text-lotus-indigo dark:text-lotus-paper/70">
              Arnab&apos;s Concierge:
            </p>
            <h2 className="font-nyu-ultra text-xl leading-tight md:text-2xl">
              Agador Spartacus
            </h2>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            session.verified || session.freeRemaining > 0
              ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
              : "bg-lotus-indigo/15 text-lotus-indigo dark:bg-lotus-paper/15 dark:text-lotus-paper"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              session.verified || session.freeRemaining > 0 ? "bg-emerald-500" : "bg-lotus-madder"
            }`}
            aria-hidden
          />
          {badgeLabel}
        </span>
      </div>

      {/* Verified identity ribbon */}
      {session.verified && session.identity && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-600/20 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-900 dark:border-emerald-400/20 dark:text-emerald-200">
          <span>
            Verified as <strong>{session.identity.name}</strong> ({session.identity.email})
          </span>
          <button
            type="button"
            onClick={handleResetIdentity}
            className="font-semibold underline underline-offset-2 hover:no-underline"
          >
            Switch account
          </button>
        </div>
      )}

      {/* Starter prompt pills */}
      <div className="mt-4 flex flex-wrap gap-2">
        {STARTER_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={loading || isRateLimited}
            onClick={() => sendMessage(prompt)}
            className="rounded-full border border-lotus-indigo/25 bg-white/80 px-3 py-1.5 text-xs font-semibold text-lotus-indigo transition hover:-translate-y-[1px] hover:border-lotus-indigo/60 disabled:opacity-50 dark:border-lotus-paper/20 dark:bg-white/10 dark:text-lotus-paper"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Conversation feed */}
      <div
        className="mt-5 max-h-[380px] space-y-4 overflow-y-auto rounded-2xl border border-lotus-indigo/15 bg-white/70 p-4 dark:border-lotus-paper/10 dark:bg-black/30"
        aria-live="polite"
      >
        {turns.map((turn, index) => (
          <div
            key={index}
            className={`flex flex-col ${turn.role === "user" ? "items-end" : "items-start"}`}
          >
            <div
              className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                turn.role === "user"
                  ? "bg-lotus-indigo text-lotus-paper shadow-sm"
                  : "border border-lotus-indigo/15 bg-lotus-paper text-lotus-ink shadow-sm dark:border-lotus-paper/15 dark:bg-zinc-900 dark:text-lotus-paper"
              }`}
            >
              <p className="whitespace-pre-line">{turn.content}</p>

              {turn.suggestedLinks && turn.suggestedLinks.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {turn.suggestedLinks.map((link) => {
                    if (link.href.startsWith("#")) {
                      return (
                        <button
                          key={`${link.href}-${link.label}`}
                          type="button"
                          onClick={() => goToSlideHash(link.href)}
                          className="inline-flex items-center gap-1 rounded-lg border border-lotus-indigo/25 bg-white/80 px-2.5 py-1 text-xs font-semibold text-lotus-indigo underline-offset-2 hover:underline dark:border-lotus-paper/20 dark:bg-white/10 dark:text-lotus-paper"
                        >
                          {link.label} &rarr;
                        </button>
                      );
                    }
                    return (
                      <Link
                        key={`${link.href}-${link.label}`}
                        href={link.href}
                        className="inline-flex items-center gap-1 rounded-lg border border-lotus-indigo/25 bg-white/80 px-2.5 py-1 text-xs font-semibold text-lotus-indigo underline-offset-2 hover:underline dark:border-lotus-paper/20 dark:bg-white/10 dark:text-lotus-paper"
                      >
                        {link.label} &rarr;
                      </Link>
                    );
                  })}
                </div>
              )}

              {(turn.draft || turn.recommendCalendar) && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-lotus-indigo/10 pt-3 dark:border-lotus-paper/10">
                  {turn.draft && (
                    <button
                      type="button"
                      onClick={() => applyDraftToForm(turn.draft!)}
                      className="inline-flex items-center rounded-xl bg-lotus-indigo px-3.5 py-2 text-xs font-semibold text-lotus-paper shadow transition hover:bg-lotus-ink"
                    >
                      Pre-fill message form &rarr;
                    </button>
                  )}
                  {turn.recommendCalendar && (
                    <button
                      type="button"
                      onClick={() => goToSlideHash("book-now")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-lotus-indigo/30 px-3.5 py-2 text-xs font-semibold text-lotus-indigo transition hover:border-lotus-indigo/60 dark:border-lotus-paper/25 dark:text-lotus-paper"
                    >
                      Book a time on calendar &rarr;
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex items-start">
            <div className="rounded-2xl border border-lotus-indigo/15 bg-white px-4 py-2.5 text-xs text-lotus-ink/70 dark:border-lotus-paper/15 dark:bg-zinc-900 dark:text-lotus-paper/70">
              Agador is thinking&hellip;
            </div>
          </div>
        )}
      </div>

      {/* Inline Identity Verification Gate (appears after free questions are used) */}
      {showVerifyGate && !session.verified && (
        <div className="mt-4 rounded-2xl border border-lotus-indigo/25 bg-white/90 p-5 shadow-md dark:border-lotus-paper/20 dark:bg-zinc-900/80">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.24em] text-lotus-indigo dark:text-lotus-paper/70">
                Quick Identity Check
              </p>
              <h3 className="mt-1 font-nyu-ultra text-lg leading-snug">
                Verify your email to keep chatting
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-lotus-ink/75 dark:text-lotus-paper/75">
                You&apos;ve used your {session.freeLimit} free questions. Confirm your email with a
                6-digit code to unlock {session.verifiedLimit} more questions with Agador.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowVerifyGate(false);
                setPendingQuestion(null);
              }}
              aria-label="Close verification panel"
              className="rounded-lg px-2 py-1 text-xs font-semibold text-lotus-ink/60 hover:text-lotus-ink dark:text-lotus-paper/60 dark:hover:text-lotus-paper"
            >
              Dismiss
            </button>
          </div>

          {pendingQuestion && (
            <p className="mt-3 rounded-xl border border-lotus-indigo/15 bg-lotus-paper/80 px-3 py-2 text-xs text-lotus-ink/80 dark:border-lotus-paper/15 dark:bg-white/5 dark:text-lotus-paper/80">
              Queued question: <span className="font-semibold">&ldquo;{pendingQuestion}&rdquo;</span>
            </p>
          )}

          {verifyStep === "details" ? (
            <form onSubmit={handleRequestCode} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelClass} htmlFor="verify-name">
                    Your name
                  </label>
                  <input
                    id="verify-name"
                    type="text"
                    required
                    maxLength={120}
                    autoComplete="name"
                    value={verifyName}
                    onChange={(e) => setVerifyName(e.target.value)}
                    placeholder="Alex Rivera"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="verify-email">
                    Your email
                  </label>
                  <input
                    id="verify-email"
                    type="email"
                    required
                    maxLength={200}
                    autoComplete="email"
                    value={verifyEmail}
                    onChange={(e) => setVerifyEmail(e.target.value)}
                    placeholder="alex@company.com"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className={labelClass} htmlFor="verify-phone">
                  Phone number{" "}
                  <span className="font-normal text-lotus-ink/50 dark:text-lotus-paper/50">
                    (optional)
                  </span>
                </label>
                <input
                  id="verify-phone"
                  type="tel"
                  maxLength={25}
                  autoComplete="tel"
                  value={verifyPhone}
                  onChange={(e) => setVerifyPhone(e.target.value)}
                  placeholder="+1 (555) 123-4567"
                  className={inputClass}
                />
              </div>

              {/* Honeypot */}
              <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
                <label htmlFor="verify-company">Company</label>
                <input
                  id="verify-company"
                  name="company"
                  tabIndex={-1}
                  autoComplete="off"
                  value={verifyCompany}
                  onChange={(e) => setVerifyCompany(e.target.value)}
                />
              </div>

              {siteKey && <div ref={widgetRef} className="pt-1" />}

              {verifyError && (
                <p
                  role="alert"
                  className="rounded-xl border border-lotus-madder/40 bg-lotus-madder/5 px-3 py-2 text-xs text-lotus-madder"
                >
                  {verifyError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={verifyLoading || (Boolean(siteKey) && !turnstileToken)}
                  className={`${heroPrimaryButtonStyle} disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  {verifyLoading ? "Sending code…" : "Send 6-digit code"}
                </button>
                <button
                  type="button"
                  onClick={() => goToSlideHash("send-message")}
                  className="text-xs font-semibold text-lotus-indigo underline underline-offset-2 hover:no-underline dark:text-lotus-paper/80"
                >
                  Or send a direct message instead
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleConfirmCode} className="mt-4 space-y-3">
              <p className="text-xs text-lotus-ink/80 dark:text-lotus-paper/80">
                We sent a 6-digit code to <strong>{maskedEmail}</strong>. Enter it below (expires
                in 10 minutes).
              </p>

              <div>
                <label className={labelClass} htmlFor="verify-code">
                  6-digit verification code
                </label>
                <input
                  id="verify-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="123456"
                  className={`${inputClass} font-mono text-base tracking-[0.35em]`}
                />
              </div>

              {verifyError && (
                <p
                  role="alert"
                  className="rounded-xl border border-lotus-madder/40 bg-lotus-madder/5 px-3 py-2 text-xs text-lotus-madder"
                >
                  {verifyError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={verifyLoading || verifyCode.length !== 6}
                  className={`${heroPrimaryButtonStyle} disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  {verifyLoading ? "Verifying…" : "Verify & continue"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVerifyStep("details");
                    setVerifyError("");
                  }}
                  className={`${heroOutlineButtonStyle} py-2.5 text-xs`}
                >
                  Change email / resend
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Quota exhausted notice for verified visitors */}
      {isRateLimited ? (
        <div className="mt-4 rounded-2xl border border-lotus-indigo/25 bg-white/85 p-4 text-sm dark:border-lotus-paper/20 dark:bg-zinc-900/70">
          <p className="font-semibold text-lotus-ink dark:text-lotus-paper">
            You&apos;ve reached the {session.verifiedLimit}-question limit for this 24-hour session.
          </p>
          <p className="mt-1 text-xs text-lotus-ink/75 dark:text-lotus-paper/75">
            Ready to continue with Arnab directly? Send a message or grab a live slot on his
            calendar.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => applyDraftToForm(null)}
              className={`${heroPrimaryButtonStyle} py-2 text-xs`}
            >
              Send a message &rarr;
            </button>
            <button
              type="button"
              onClick={() => goToSlideHash("book-now")}
              className={`${heroOutlineButtonStyle} py-2 text-xs`}
            >
              Book a time on calendar &rarr;
            </button>
          </div>
        </div>
      ) : (
        /* Input form */
        <form
          onSubmit={(event) => {
            event.preventDefault();
            sendMessage(input);
          }}
          className="mt-4 flex flex-col gap-3 sm:flex-row"
        >
          <label htmlFor="concierge-input" className="sr-only">
            Chat with Agador
          </label>
          <input
            id="concierge-input"
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={
              !session.verified && session.freeRemaining <= 0
                ? "Verify your email to ask another question…"
                : "Ask Agador about Arnab's work, or describe what you'd like to collaborate on…"
            }
            maxLength={400}
            className="flex-1 rounded-xl border border-lotus-indigo/25 bg-white px-3.5 py-2.5 text-sm text-lotus-ink shadow-sm transition placeholder:text-lotus-ink/40 focus:outline-none focus:ring-2 focus:ring-lotus-indigo dark:bg-white/5 dark:text-lotus-paper dark:placeholder:text-lotus-paper/40"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className={`${heroPrimaryButtonStyle} justify-center disabled:cursor-not-allowed disabled:opacity-50`}
          >
            {!session.verified && session.freeRemaining <= 0 ? "Verify & Ask" : "Chat with Agador"}
          </button>
        </form>
      )}
    </div>
  );
};
