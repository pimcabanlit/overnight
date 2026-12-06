// One small adapter per provider, each through the provider's official SDK (REVIEW.md rule 8: never a
// raw fetch to the gateway). In Functions, AI Gateway injects each provider's key and base URL, so the
// clients are made with no credentials (netlify-ai-gateway skill). Only tests pass `endpoints`, to point
// the SDKs at test/helpers/fake-gateway.mts. The SDKs' own retries are off: the gateway module decides
// what is retried (one retry after a malformed answer), so a call is never paid for twice by surprise.
import type { Provider } from "./models.mts";

export type CompleteRequest = { model: string; system: string; user: string; maxOutputTokens: number; signal: AbortSignal };
export type CompleteResult = { text: string; inputTokens: number; outputTokens: number };
export type Complete = (req: CompleteRequest) => Promise<CompleteResult>;
export type ProviderClients = Record<Provider, Complete>;

/** For tests only: a base URL and a placeholder key per provider. */
export type Endpoints = { baseURL: Record<Provider, string>; apiKey: string };

const count = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : 0);

export function createProviderClients(endpoints?: Endpoints): ProviderClients {
  return {
    async anthropic(req) {
      const { default: Anthropic } = await import("@anthropic-ai/sdk");
      const client = new Anthropic({ maxRetries: 0, ...(endpoints ? { apiKey: endpoints.apiKey, baseURL: endpoints.baseURL.anthropic } : {}) });
      const res = await client.messages.create(
        { model: req.model, max_tokens: req.maxOutputTokens, system: req.system, messages: [{ role: "user", content: req.user }] },
        { signal: req.signal },
      );
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      return { text, inputTokens: count(res.usage?.input_tokens), outputTokens: count(res.usage?.output_tokens) };
    },
    async openai(req) {
      const { default: OpenAI } = await import("openai");
      const client = new OpenAI({ maxRetries: 0, ...(endpoints ? { apiKey: endpoints.apiKey, baseURL: endpoints.baseURL.openai } : {}) });
      const res = await client.responses.create(
        // JSON mode needs the word "json" in the input messages, and `instructions` don't count (a real 400,
        // found by the note's measured call on Dec 6), so the system prompt goes in as a developer message.
        {
          model: req.model,
          input: [
            { role: "developer", content: req.system },
            { role: "user", content: req.user },
          ],
          max_output_tokens: req.maxOutputTokens,
          text: { format: { type: "json_object" } },
        },
        { signal: req.signal },
      );
      return { text: res.output_text ?? "", inputTokens: count(res.usage?.input_tokens), outputTokens: count(res.usage?.output_tokens) };
    },
    async gemini(req) {
      const { GoogleGenAI } = await import("@google/genai");
      const client = new GoogleGenAI({
        httpOptions: { retryOptions: { attempts: 1 }, ...(endpoints ? { baseUrl: endpoints.baseURL.gemini } : {}) },
        ...(endpoints ? { apiKey: endpoints.apiKey } : {}),
      });
      const res = await client.models.generateContent({
        model: req.model,
        contents: req.user,
        config: { systemInstruction: req.system, maxOutputTokens: req.maxOutputTokens, responseMimeType: "application/json", abortSignal: req.signal },
      });
      // Gemini bills thinking as output, so it is counted with the answer.
      return { text: res.text ?? "", inputTokens: count(res.usageMetadata?.promptTokenCount), outputTokens: count(res.usageMetadata?.candidatesTokenCount) + count(res.usageMetadata?.thoughtsTokenCount) };
    },
  };
}
