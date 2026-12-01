import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

export interface AIConfig {
  geminiApiKey: string;
  geminiModel: string;
  chromaUrl: string;
}

export const aiConfig: AIConfig = {
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
  chromaUrl: process.env.CHROMA_URL ?? 'http://localhost:8000',
};

let cachedClient: GoogleGenAI | null = null;

/**
 * Returns a singleton GoogleGenAI client configured with GEMINI_API_KEY.
 * Throws if GEMINI_API_KEY is missing when an actual API call is attempted.
 */
export function getGeminiClient(): GoogleGenAI {
  if (!aiConfig.geminiApiKey) {
    throw new Error(
      'Missing GEMINI_API_KEY in environment variables. Add it to your root .env file.'
    );
  }

  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey: aiConfig.geminiApiKey });
  }

  return cachedClient;
}

export interface GeminiHealthResult {
  ok: boolean;
  model: string;
  chromaUrl: string;
  latencyMs: number;
  error?: string;
}

/**
 * Verifies connectivity and API key validity against the configured Gemini model.
 */
export async function checkGeminiHealth(): Promise<GeminiHealthResult> {
  const start = Date.now();

  try {
    const client = getGeminiClient();
    const response = await client.models.generateContent({
      model: aiConfig.geminiModel,
      contents: 'Reply with OK',
    });

    const text = response.text?.trim() ?? '';

    return {
      ok: text.length > 0,
      model: aiConfig.geminiModel,
      chromaUrl: aiConfig.chromaUrl,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      ok: false,
      model: aiConfig.geminiModel,
      chromaUrl: aiConfig.chromaUrl,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Unknown Gemini health check error',
    };
  }
}