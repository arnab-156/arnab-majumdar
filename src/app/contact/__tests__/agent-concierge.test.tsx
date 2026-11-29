import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

import { AgentConcierge } from "../agent-concierge";

jest.mock("next/image", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt={String(props.alt ?? "")} src={String(props.src ?? "")} />;
  },
}));

describe("AgentConcierge identity verification gate", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test("opens verification gate after free questions are used and auto-sends queued question after OTP verification", async () => {
    const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url === "/api/agent/session") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            verified: false,
            identity: null,
            freeLimit: 2,
            freeUsed: 2,
            freeRemaining: 0,
            verifiedLimit: 12,
            verifiedUsed: 0,
            verifiedRemaining: 12,
          }),
        } as Response;
      }

      if (url === "/api/agent/verify/start") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            maskedEmail: "al**@company.com",
            expiresInSeconds: 600,
          }),
        } as Response;
      }

      if (url === "/api/agent/verify/confirm") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            identity: { name: "Alex Rivera", email: "alex@company.com", phone: "555-010-9999" },
            verifiedLimit: 12,
            verifiedUsed: 0,
            verifiedRemaining: 12,
          }),
        } as Response;
      }

      if (url === "/api/agent") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            reply: "Arnab led front-end and WCAG accessibility initiatives at Bonobos and ShopRunner.",
            quota: {
              verified: true,
              freeLimit: 2,
              freeRemaining: 0,
              verifiedLimit: 12,
              verifiedRemaining: 11,
            },
          }),
        } as Response;
      }

      throw new Error(`Unexpected fetch: ${url}`);
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    render(<AgentConcierge />);

    // Wait for session hydration to show "Verify to continue"
    await waitFor(() => {
      expect(screen.getByText("Verify to continue")).toBeInTheDocument();
    });

    // Submitting a question should open the inline verification gate without calling /api/agent
    const chatInput = screen.getByLabelText("Chat with Agador");
    fireEvent.change(chatInput, { target: { value: "Tell me about Bonobos" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify & Ask" }));

    expect(screen.getByText("Verify your email to keep chatting")).toBeInTheDocument();
    expect(screen.getByText(/Tell me about Bonobos/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith("/api/agent", expect.anything());

    // Step 1: submit identity details
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Alex Rivera" } });
    fireEvent.change(screen.getByLabelText("Your email"), {
      target: { value: "alex@company.com" },
    });
    fireEvent.change(screen.getByLabelText(/Phone number/i), {
      target: { value: "555-010-9999" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send 6-digit code" }));

    await waitFor(() => {
      expect(screen.getByText(/al\*\*@company\.com/)).toBeInTheDocument();
    });

    // Step 2: submit 6-digit code
    fireEvent.change(screen.getByLabelText("6-digit verification code"), {
      target: { value: "482913" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify & continue" }));

    // Queued question should auto-send and show verified status + answer
    await waitFor(() => {
      expect(
        screen.getByText(
          "Arnab led front-end and WCAG accessibility initiatives at Bonobos and ShopRunner."
        )
      ).toBeInTheDocument();
    });

    expect(screen.getByText("Verified · 11 left")).toBeInTheDocument();
    expect(screen.getByText(/Alex Rivera/)).toBeInTheDocument();
  });

  test("disables chat and shows contact options when verified quota is exhausted", async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        verified: true,
        identity: { name: "Alex Rivera", email: "alex@company.com" },
        freeLimit: 2,
        freeUsed: 2,
        freeRemaining: 0,
        verifiedLimit: 12,
        verifiedUsed: 12,
        verifiedRemaining: 0,
      }),
    })) as unknown as typeof fetch;

    render(<AgentConcierge />);

    await waitFor(() => {
      expect(screen.getByText("Verified · 0 left")).toBeInTheDocument();
    });
    expect(
      screen.getByText(/reached the 12-question limit for this 24-hour session/i)
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Chat with Agador")).not.toBeInTheDocument();
  });
});
