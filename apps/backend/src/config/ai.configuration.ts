import { registerAs } from '@nestjs/config';

export const AI_CONFIG_NAMESPACE = 'ai';

export interface AiConfig {
  provider: 'mock' | 'gemini';
  geminiApiKey: string | null;
  geminiModel: string;
  timeoutMs: number;
  maxContextKb: number;
  mlServiceUrl: string;
  mlServiceSecret?: string;
}

export default registerAs(AI_CONFIG_NAMESPACE, (): AiConfig => {
  const rawProvider = (process.env.AI_PROVIDER ?? '').toLowerCase().trim();
  const isTest = process.env.NODE_ENV === 'test';
  // In test, default to mock regardless of env to avoid external calls
  const provider: AiConfig['provider'] =
    rawProvider === 'gemini'
      ? 'gemini'
      : isTest
        ? 'mock'
        : (rawProvider as AiConfig['provider']) || 'mock';

  return {
    provider,
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || null,
    geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-1.5-flash',
    timeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 10_000),
    maxContextKb: Number(process.env.AI_MAX_CONTEXT_KB ?? 50),
    mlServiceUrl: process.env.ML_SERVICE_URL?.trim() || 'http://localhost:8000',
    mlServiceSecret: process.env.ML_SERVICE_SECRET?.trim() || undefined,
  };
});
