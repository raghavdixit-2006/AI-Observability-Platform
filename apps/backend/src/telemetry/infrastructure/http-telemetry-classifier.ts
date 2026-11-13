import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import {
  AI_CONFIG_NAMESPACE,
  type AiConfig,
} from '../../config/ai.configuration';
import type {
  ClassificationResult,
  TelemetryClassifier,
} from '../domain/telemetry-classifier.port';

const MAX_MESSAGE_LENGTH = 4096;
const DEFAULT_MODEL_NAME = 'log-classifier';
const DEFAULT_MODEL_VERSION = '1.0.0';
const DEFAULT_TIMEOUT_MS = 3000;

@Injectable()
export class HttpTelemetryClassifier implements TelemetryClassifier {
  private readonly mlServiceUrl: string;
  private readonly mlServiceSecret?: string;
  private readonly timeoutMs: number;

  constructor(
    private readonly configService: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    const aiConfig = this.configService.get<AiConfig>(AI_CONFIG_NAMESPACE);
    this.mlServiceUrl =
      aiConfig?.mlServiceUrl ||
      process.env.ML_SERVICE_URL?.trim() ||
      'http://localhost:8000';
    this.mlServiceSecret =
      aiConfig?.mlServiceSecret ||
      process.env.ML_SERVICE_SECRET?.trim() ||
      undefined;
    this.timeoutMs = aiConfig?.timeoutMs
      ? Math.min(aiConfig.timeoutMs, DEFAULT_TIMEOUT_MS)
      : DEFAULT_TIMEOUT_MS;
    logger.setContext(HttpTelemetryClassifier.name);
  }

  async classify(message: string): Promise<ClassificationResult> {
    const trimmed = (message ?? '').trim();
    if (!trimmed || trimmed === '(empty)') {
      throw new Error('Cannot classify empty or whitespace-only message');
    }

    const clamped = trimmed.slice(0, MAX_MESSAGE_LENGTH);
    const start = Date.now();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.mlServiceSecret) {
      headers['X-Internal-Token'] = this.mlServiceSecret;
    }

    // Bounded retries: 2 attempts with backoff (150ms)
    let lastError: Error | null = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const res = await fetch(`${this.mlServiceUrl}/predict`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ message: clamped }),
          signal: controller.signal,
        });

        if (res.ok) {
          const data = (await res.json()) as {
            classification: string;
            isError: boolean;
            confidence: number;
            modelName?: string;
            modelVersion?: string;
          };
          const latencyMs = Date.now() - start;

          return {
            label: data.classification === 'ERROR' ? 'ERROR' : 'NON_ERROR',
            isError: Boolean(data.isError),
            confidence: Number(data.confidence),
            modelName: data.modelName ?? DEFAULT_MODEL_NAME,
            modelVersion: data.modelVersion ?? DEFAULT_MODEL_VERSION,
            classifiedAt: new Date().toISOString(),
            latencyMs,
          };
        }

        const errText = await res.text();
        this.logger.warn(
          { status: res.status, errText, attempt },
          'ML prediction service returned non-200',
        );
        lastError = new Error(`ML service returned status ${res.status}`);
      } catch (err: unknown) {
        const error = err as Error;
        lastError =
          error.name === 'AbortError'
            ? new Error(`ML prediction timed out after ${this.timeoutMs}ms`)
            : error;
        this.logger.warn(
          { reason: lastError.message, attempt },
          'ML prediction request failed',
        );
      } finally {
        clearTimeout(timer);
      }

      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    }

    throw (
      lastError ?? new Error('Failed to classify message after retry attempts')
    );
  }
}
