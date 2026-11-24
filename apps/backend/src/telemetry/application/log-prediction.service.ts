import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import {
  AI_CONFIG_NAMESPACE,
  type AiConfig,
} from '../../config/ai.configuration';

export interface LogPredictionResult {
  classification: string;
  isError: boolean;
  confidence: number;
}

export interface LogClassifierHealth {
  status: string;
  model?: string;
  classes?: string[];
}

@Injectable()
export class LogPredictionService {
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
    this.timeoutMs = aiConfig?.timeoutMs || 5000;
    logger.setContext(LogPredictionService.name);
  }

  async predict(message: string): Promise<LogPredictionResult> {
    const trimmed = message?.trim();
    if (!trimmed) {
      throw new BadRequestException('Message cannot be empty');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (this.mlServiceSecret) {
        headers['X-Internal-Token'] = this.mlServiceSecret;
      }

      const res = await fetch(`${this.mlServiceUrl}/predict`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ message: trimmed }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text();
        this.logger.error(
          { status: res.status, errText },
          'ML prediction service returned non-200',
        );
        throw new ServiceUnavailableException('ML prediction service error');
      }

      const data = (await res.json()) as LogPredictionResult;
      return {
        classification: data.classification,
        isError: Boolean(data.isError),
        confidence: Number(data.confidence),
      };
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        throw new ServiceUnavailableException(
          'ML prediction service timed out',
        );
      }
      if (
        error instanceof BadRequestException ||
        error instanceof ServiceUnavailableException
      ) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error({ reason }, 'Failed to reach ML prediction service');
      throw new ServiceUnavailableException(
        'ML prediction service unavailable',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async getHealth(): Promise<LogClassifierHealth> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(`${this.mlServiceUrl}/health`, {
        method: 'GET',
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new ServiceUnavailableException('ML service health check failed');
      }

      return (await res.json()) as LogClassifierHealth;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(
        'ML prediction service unavailable',
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
