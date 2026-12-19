import { GoogleGenAI } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

// Fast low-latency primary model for real-time newsroom sweeps, with gemini-4-hydrogen fallback
export const GEMINI_NEWS_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_FALLBACK_MODEL = 'gemini-4-hydrogen';

export function formatGeminiErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  const lower = raw.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
    return 'Gemini API key is invalid or unauthorized. Please check Settings > Secrets.';
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return 'Gemini API quota limit reached. Please retry shortly or check your API billing tier in Settings > Secrets.';
  }
  if (lower.includes('timed out') || lower.includes('timeout')) {
    return 'The AI synthesis request timed out. Please retry your live sweep.';
  }
  if (lower.includes('503') || lower.includes('high demand') || lower.includes('unavailable')) {
    return 'Gemini service is temporarily experiencing high demand. Please retry in a few seconds.';
  }
  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      const nested = parsed?.error?.message;
      if (typeof nested === 'string' && nested.trim()) {
        return nested.trim().slice(0, 220);
      }
    } catch {
      // Fall through
    }
  }
  return raw.slice(0, 240) || fallback;
}

function isRetryableModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  const status = (err as { status?: number })?.status;
  return (
    status === 503 ||
    status === 429 ||
    status === 500 ||
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('high demand') ||
    msg.includes('unavailable') ||
    msg.includes('resource_exhausted')
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export interface InteractionJsonParams {
  input: string;
  systemInstruction?: string;
  schema: Record<string, unknown>;
}

export async function runStructuredInteraction(params: InteractionJsonParams): Promise<{
  text: string;
  modelUsed: string;
}> {
  const ai = getGeminiClient();
  const candidates: Array<{
    model: string;
    thinkingLevel: 'minimal' | 'low';
    timeoutMs: number;
  }> = [
    { model: GEMINI_NEWS_MODEL, thinkingLevel: 'minimal', timeoutMs: 22_000 },
    { model: GEMINI_FALLBACK_MODEL, thinkingLevel: 'low', timeoutMs: 25_000 },
  ];

  let lastError: unknown = null;

  for (const candidate of candidates) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: candidate.model,
          input: params.input,
          ...(params.systemInstruction
            ? { system_instruction: params.systemInstruction }
            : {}),
          generation_config: { thinking_level: candidate.thinkingLevel },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: params.schema,
          },
          store: false,
        }),
        candidate.timeoutMs,
        `Gemini (${candidate.model})`
      );

      const text = interaction.output_text?.trim() ?? '';
      if (text) {
        return { text, modelUsed: candidate.model };
      }
      lastError = new Error(`Model ${candidate.model} returned an empty response.`);
    } catch (err: unknown) {
      lastError = err;
      if (!isRetryableModelError(err)) {
        throw err;
      }
    }
  }

  throw lastError ?? new Error('Unable to complete Gemini synthesis.');
}
