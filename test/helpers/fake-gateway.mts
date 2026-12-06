// A fake AI Gateway: a local HTTP server that answers the three providers' APIs in their own shapes
// (Anthropic messages, OpenAI responses, Gemini generateContent), so the real SDKs in
// netlify/lib/providers.mts are exercised end to end with no network, key or credit. It records exactly
// what each call carried, for the "what we sent" tests.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createProviderClients, type ProviderClients } from "../../netlify/lib/providers.mts";
import type { Provider } from "../../netlify/lib/models.mts";

export type Received = { provider: Provider; model: string; system: string; user: string; maxOutputTokens: number | null };
export type Reply =
  | { text: string; inputTokens?: number; outputTokens?: number; delayMs?: number }
  | { status: number; error?: string; delayMs?: number };
export type Responder = (r: Received, index: number) => Reply;

const tokens = (s: string) => Math.ceil(s.length / 4);

export class FakeGateway {
  received: Received[] = [];
  respond: Responder = () => ({ text: "{}" });
  private server: Server | null = null;
  private base = "";

  async start(): Promise<this> {
    this.server = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => void this.handle(req.url ?? "", body, res));
    });
    await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  async stop() {
    this.server?.closeAllConnections();
    await new Promise<void>((resolve) => this.server?.close(() => resolve()) ?? resolve());
  }

  /** The real provider clients, pointed at this fake. */
  clients(): ProviderClients {
    return createProviderClients({ apiKey: "fake-key", baseURL: { anthropic: `${this.base}/anthropic`, openai: `${this.base}/openai`, gemini: `${this.base}/gemini` } });
  }

  private async handle(url: string, raw: string, res: import("node:http").ServerResponse) {
    const body = JSON.parse(raw || "{}");
    let r: Received;
    if (url.startsWith("/anthropic/v1/messages")) {
      const content = body.messages?.[0]?.content;
      r = { provider: "anthropic", model: body.model, system: typeof body.system === "string" ? body.system : JSON.stringify(body.system), user: typeof content === "string" ? content : JSON.stringify(content), maxOutputTokens: body.max_tokens ?? null };
    } else if (url.startsWith("/openai/responses")) {
      // As the real API does: JSON mode needs "json" in the input messages (instructions don't count).
      const input: { role: string; content: string }[] = typeof body.input === "string" ? [{ role: "user", content: body.input }] : (body.input ?? []);
      if (body.text?.format?.type === "json_object" && !input.some((m) => /json/i.test(m.content))) {
        res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: { type: "invalid_request_error", message: "Response input messages must contain the word 'json' in some form to use 'text.format' of type 'json_object'." } }));
        return;
      }
      const system = [body.instructions ?? "", ...input.filter((m) => m.role === "developer" || m.role === "system").map((m) => m.content)].join("");
      const user = input.filter((m) => m.role === "user").map((m) => m.content).join("");
      r = { provider: "openai", model: body.model, system, user, maxOutputTokens: body.max_output_tokens ?? null };
    } else if (url.startsWith("/gemini/")) {
      const model = decodeURIComponent(url.match(/models\/([^:]+):generateContent/)?.[1] ?? "");
      const sys = body.systemInstruction?.parts?.map((p: { text: string }) => p.text).join("") ?? "";
      const user = body.contents?.map((c: { parts: { text: string }[] }) => c.parts.map((p) => p.text).join("")).join("") ?? "";
      r = { provider: "gemini", model, system: sys, user, maxOutputTokens: body.generationConfig?.maxOutputTokens ?? null };
    } else {
      res.writeHead(404).end();
      return;
    }
    const index = this.received.push(r) - 1;
    const reply = this.respond(r, index);
    if (reply.delayMs) await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
    if (res.destroyed) return;
    if ("status" in reply) {
      res.writeHead(reply.status, { "content-type": "application/json" }).end(JSON.stringify({ error: { type: reply.error ?? "error", message: reply.error ?? "error" } }));
      return;
    }
    const inTok = reply.inputTokens ?? tokens(r.system + r.user);
    const outTok = reply.outputTokens ?? tokens(reply.text);
    let out: unknown;
    if (r.provider === "anthropic") {
      out = { id: "msg_fake", type: "message", role: "assistant", model: r.model, content: [{ type: "text", text: reply.text }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: inTok, output_tokens: outTok } };
    } else if (r.provider === "openai") {
      out = {
        id: "resp_fake", object: "response", created_at: 0, model: r.model, status: "completed",
        output: [{ type: "message", id: "msg_fake", role: "assistant", status: "completed", content: [{ type: "output_text", text: reply.text, annotations: [] }] }],
        usage: { input_tokens: inTok, output_tokens: outTok, total_tokens: inTok + outTok },
      };
    } else {
      out = { candidates: [{ content: { role: "model", parts: [{ text: reply.text }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: inTok, candidatesTokenCount: outTok, totalTokenCount: inTok + outTok } };
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(out));
  }
}

export const MODELS = {
  writer: { provider: "gemini", model: "fake-writer", usdPerMTokIn: 0.5, usdPerMTokOut: 3 },
  auditor: { provider: "anthropic", model: "fake-auditor", usdPerMTokIn: 1, usdPerMTokOut: 5 },
} as const;
