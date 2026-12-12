import { env } from "./env";

/**
 * Google Gemini (free tier from Google AI Studio). Called over plain HTTPS so
 * no extra package is needed. The key comes from GEMINI_API_KEY in
 * .env.local and is only ever sent to Google, in a header.
 */

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

interface GeminiRequest {
  system: string;
  parts: Part[];
  maxOutputTokens: number;
  /** OpenAPI-style schema (Gemini responseSchema) to force a JSON answer. */
  responseSchema?: Record<string, unknown>;
  timeoutMs: number;
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

export async function geminiGenerate(req: GeminiRequest): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel())}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: req.system }] },
    contents: [{ role: "user", parts: req.parts }],
    generationConfig: {
      maxOutputTokens: req.maxOutputTokens,
      temperature: 0.3,
      ...(req.responseSchema ? { responseMimeType: "application/json", responseSchema: req.responseSchema } : {}),
    },
  };

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.geminiKey() },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(req.timeoutMs),
    });
  } catch {
    throw new GeminiError("Could not reach the AI service.");
  }
  if (!res.ok) {
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      // Google answers 400 "API key not valid" for a bad key.
      const detail = await res.text().catch(() => "");
      if (/api key/i.test(detail) || res.status !== 400) throw new GeminiError("The GEMINI_API_KEY is not valid.", res.status);
    }
    if (res.status === 429) throw new GeminiError("The AI service is busy. Try again shortly.", 429);
    throw new GeminiError(`AI service error ${res.status}`, res.status);
  }

  const data = (await res.json()) as GeminiResponse;
  if (data.promptFeedback?.blockReason) throw new GeminiError("The AI declined to answer.");
  const candidate = data.candidates?.[0];
  if (candidate?.finishReason === "SAFETY" || candidate?.finishReason === "PROHIBITED_CONTENT") {
    throw new GeminiError("The AI declined to answer.");
  }
  const text = (candidate?.content?.parts ?? [])
    .filter((p) => !p.thought)
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!text) throw new GeminiError("The AI gave an empty answer.");
  return text;
}
