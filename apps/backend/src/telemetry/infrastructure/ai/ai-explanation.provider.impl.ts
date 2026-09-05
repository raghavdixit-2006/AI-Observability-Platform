import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  AI_CONFIG_NAMESPACE,
  type AiConfig,
} from '../../../config/ai.configuration';
import type {
  AIExplanationContext,
  AIExplanationProvider,
} from '../../application/ports/ai-explanation.provider.port';
import type { AIExplanation } from '../../domain/explanation.types';
import { AIResultDto } from './ai-result.dto';

@Injectable()
export class AiExplanationProviderImpl implements AIExplanationProvider {
  private readonly config: AiConfig;

  constructor(
    private readonly configService: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    this.config = this.configService.getOrThrow<AiConfig>(AI_CONFIG_NAMESPACE);
    logger.setContext(AiExplanationProviderImpl.name);
  }

  async generateAnomalyExplanation(
    context: AIExplanationContext,
  ): Promise<AIExplanation> {
    const start = Date.now();
    this.logger.info(
      {
        anomalyId: context.anomaly.anomalyId,
        metric: context.anomaly.metric,
        bucket: context.bucket.start.toISOString(),
      },
      'AI explanation requested',
    );

    // If provider is mock or no key, return deterministic mock
    if (this.config.provider === 'mock' || !this.config.geminiApiKey) {
      const result = this.buildMockExplanation(context);
      this.logger.info(
        { latencyMs: Date.now() - start, provider: 'mock' },
        'AI provider mock succeeded',
      );
      return result;
    }

    try {
      const prompt = this.buildPrompt(context);
      const raw = await this.callGemini(prompt, this.config.timeoutMs);
      const parsed = await this.parseAndValidate(raw);
      this.logger.info(
        { latencyMs: Date.now() - start, provider: 'gemini' },
        'AI provider succeeded',
      );
      return parsed;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        { err: reason, anomalyId: context.anomaly.anomalyId },
        'AI provider failed',
      );
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(
        'AI provider temporarily unavailable',
      );
    }
  }

  private buildMockExplanation(context: AIExplanationContext): AIExplanation {
    const { anomaly, serviceBreakdown, representativeLogs } = context;
    const isVolume = anomaly.metric === 'log_volume';
    const topService = serviceBreakdown[0]?.service ?? 'unknown';
    const errorMessages =
      context.representativeErrorMessages.slice(0, 2).join('; ') ||
      'no distinct error messages';
    const summary = isVolume
      ? `Log volume ${anomaly.direction} detected in ${topService}: ${anomaly.value} events vs baseline ${anomaly.baselineMean.toFixed(1)}.`
      : `Error rate ${anomaly.direction} detected: ${(anomaly.value * 100).toFixed(1)}% vs baseline ${(anomaly.baselineMean * 100).toFixed(1)}% in ${topService}.`;

    const observed: string[] = [
      `Bucket ${context.bucket.start.toISOString()} had ${anomaly.value} ${anomaly.metric} (baseline mean ${anomaly.baselineMean.toFixed(1)}, z=${anomaly.zScore.toFixed(2)}).`,
      `Top service ${topService} contributed ${serviceBreakdown[0]?.count ?? 0} events.`,
    ];
    if (representativeLogs.length > 0)
      observed.push(
        `Sample log: [${representativeLogs[0].level}] ${representativeLogs[0].message.slice(0, 120)}`,
      );

    const likelyCauses = isVolume
      ? [
          `Increased traffic to ${topService}`,
          `Potential retry storm or deployment`,
        ]
      : [
          `Elevated errors in ${topService}: ${errorMessages}`,
          `Possible downstream dependency issue`,
        ];

    const affectedServices = serviceBreakdown.map((s) => s.service).slice(0, 3);
    const evidence = [
      `Anomaly zScore ${anomaly.zScore.toFixed(2)} severity ${anomaly.severity}`,
      `Service breakdown: ${serviceBreakdown.map((s) => `${s.service}:${s.count}`).join(', ')}`,
    ];
    if (context.traceIds.length > 0)
      evidence.push(`TraceIds: ${context.traceIds.slice(0, 3).join(', ')}`);

    const recommendedChecks = [
      `Check ${topService} health and recent deployments`,
      `Review error logs for bucket ${context.bucket.start.toISOString()}`,
      `Compare with previous bucket total ${context.previousBucketStats?.total ?? 0}`,
    ];

    const confidence: AIExplanation['confidence'] =
      Math.abs(anomaly.zScore) >= 5
        ? 'high'
        : Math.abs(anomaly.zScore) >= 4
          ? 'medium'
          : 'low';

    return {
      summary,
      observed,
      likelyCauses,
      affectedServices,
      evidence,
      recommendedChecks,
      confidence,
    };
  }

  private buildPrompt(context: AIExplanationContext): string {
    const anomaly = context.anomaly;
    const bucket = context.bucket;
    const serviceStats = JSON.stringify(
      context.serviceBreakdown.slice(0, 5),
      null,
      2,
    );
    const logs = context.representativeLogs
      .slice(0, 20)
      .map(
        (l) =>
          `[${l.timestamp.toISOString()}][${l.level}][${l.service}] ${l.message.slice(0, 200)}`,
      )
      .join('\n');
    const errors = context.representativeErrorMessages.slice(0, 10).join('\n');
    const traces = context.traceIds.slice(0, 10).join(', ');

    // Compact to <50KB
    let prompt = `You are an observability analysis assistant. You receive deterministic telemetry facts and statistical anomaly information. Explain using ONLY supplied evidence. Distinguish OBSERVED (facts), LIKELY (hypotheses), UNKNOWN (not available). Do not invent logs/metrics/services.

ANOMALY FACTS:
metric=${anomaly.metric}
value=${anomaly.value}
baselineMean=${anomaly.baselineMean}
baselineStdDev=${anomaly.baselineStdDev}
zScore=${anomaly.zScore}
direction=${anomaly.direction}
severity=${anomaly.severity}
timestamp=${anomaly.timestamp.toISOString()}
bucketSize=${bucket.bucketSize}
bucketStart=${bucket.start.toISOString()}
bucketEnd=${bucket.end.toISOString()}

TELEMETRY EVIDENCE (up to 100 logs, truncated):
${logs}

SERVICE STATISTICS:
${serviceStats}

REPRESENTATIVE ERRORS (max 20):
${errors}

TRACE IDS (max 20):
${traces}

PREVIOUS BUCKET: ${context.previousBucketStats ? `total=${context.previousBucketStats.total} error=${context.previousBucketStats.errorTotal}` : 'none'}
NEXT BUCKET: ${context.nextBucketStats ? `total=${context.nextBucketStats.total} error=${context.nextBucketStats.errorTotal}` : 'none'}

Respond with JSON only:
{"summary":string,"observed":string[],"likelyCauses":string[],"affectedServices":string[],"evidence":string[],"recommendedChecks":string[],"confidence":"low"|"medium"|"high"}
`;
    // Truncate if >50KB
    const maxBytes = (this.config.maxContextKb ?? 50) * 1024;
    if (Buffer.byteLength(prompt, 'utf8') > maxBytes) {
      prompt = prompt.slice(0, maxBytes);
    }
    return prompt;
  }

  private async callGemini(prompt: string, timeoutMs: number): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.config.geminiModel}:generateContent?key=${this.config.geminiApiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Gemini error ${res.status}: ${text}`);
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Empty Gemini response');
      return text;
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        throw new ServiceUnavailableException('AI provider timed out');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async parseAndValidate(raw: string): Promise<AIExplanation> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ServiceUnavailableException('Invalid AI provider response');
    }
    const dto = plainToInstance(AIResultDto, parsed);
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    if (errors.length > 0) {
      throw new ServiceUnavailableException('Invalid AI provider response');
    }
    return dto;
  }
}
