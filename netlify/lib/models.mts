// The OVERNIGHT_MODELS setting (docs/data-dictionary.md, Settings): which model writes, which audits,
// and their prices. Model IDs live here, read from the environment, never in logic (REVIEW.md rule 2).
// The writer and the auditor must come from different providers (architecture.md, The AI Gateway calls).

export const PROVIDERS = ["anthropic", "openai", "gemini"] as const;
export type Provider = (typeof PROVIDERS)[number];
export type ModelSetting = { provider: Provider; model: string; usdPerMTokIn: number; usdPerMTokOut: number };
export type Models = { writer: ModelSetting; auditor: ModelSetting };
export type Role = keyof Models;

/** AI Gateway bills 180 credits per USD (netlify-ai-gateway skill, Billing). */
export const CREDITS_PER_USD = 180;

export type ModelsErrorCode = "not_set" | "not_json" | "bad_model" | "same_provider";
export class ModelsError extends Error {
  readonly code: ModelsErrorCode;
  constructor(code: ModelsErrorCode) {
    super(`OVERNIGHT_MODELS: ${code}`);
    this.name = "ModelsError";
    this.code = code;
  }
}

function parseOne(value: unknown): ModelSetting {
  const v = value as Partial<ModelSetting> | null;
  const price = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n > 0 && n < 1_000;
  if (
    !v ||
    typeof v !== "object" ||
    !PROVIDERS.includes(v.provider as Provider) ||
    typeof v.model !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/.test(v.model) ||
    !price(v.usdPerMTokIn) ||
    !price(v.usdPerMTokOut)
  ) {
    throw new ModelsError("bad_model");
  }
  return { provider: v.provider as Provider, model: v.model, usdPerMTokIn: v.usdPerMTokIn!, usdPerMTokOut: v.usdPerMTokOut! };
}

/** Parses and checks the setting. Throws a ModelsError with a code, never the value. */
export function parseModels(raw: string | undefined): Models {
  if (!raw) throw new ModelsError("not_set");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new ModelsError("not_json");
  }
  const o = json as { writer?: unknown; auditor?: unknown } | null;
  const writer = parseOne(o?.writer);
  const auditor = parseOne(o?.auditor);
  if (writer.provider === auditor.provider) throw new ModelsError("same_provider");
  return { writer, auditor };
}

/** Credits for a call, from its token usage and the model's prices. */
export function creditsFor(m: ModelSetting, inputTokens: number, outputTokens: number): number {
  const usd = (inputTokens * m.usdPerMTokIn + outputTokens * m.usdPerMTokOut) / 1_000_000;
  return usd * CREDITS_PER_USD;
}

/**
 * The most a call can cost, before it is made: the input counted at one token per 2 characters (a
 * deliberate over-count; real text runs about 4), plus every output token allowed.
 */
export function maxCreditsFor(m: ModelSetting, inputChars: number, maxOutputTokens: number): number {
  return creditsFor(m, Math.ceil(inputChars / 2), maxOutputTokens);
}
