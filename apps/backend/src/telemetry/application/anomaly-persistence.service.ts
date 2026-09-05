import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import {
  ANOMALY_REPOSITORY,
  type AnomalyRepository,
} from '../domain/anomaly.repository.port';
import { TelemetryAnomalyService } from './telemetry-anomaly.service';
import type { PersistedAnomaly } from '../domain/anomaly.entity';

@Injectable()
export class AnomalyPersistenceService {
  constructor(
    @Inject(ANOMALY_REPOSITORY)
    private readonly anomalyRepo: AnomalyRepository,
    private readonly anomalyDetector: TelemetryAnomalyService,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(AnomalyPersistenceService.name);
  }

  /**
   * Detects anomalies for the given window and persists them.
   * Idempotent via UNIQUE(project_id, anomaly_id).
   */
  async detectAndPersist(
    organizationId: string,
    projectId: string,
    from: string | undefined,
    to: string | undefined,
  ): Promise<{ persisted: PersistedAnomaly[]; duplicates: number }> {
    const overview = await this.anomalyDetector.getAnomalies(
      organizationId,
      projectId,
      { from, to },
    );
    const persisted: PersistedAnomaly[] = [];
    let duplicates = 0;

    for (const anomaly of overview.anomalies) {
      try {
        const created = await this.anomalyRepo.create({
          organizationId,
          projectId,
          anomalyId: anomaly.anomalyId,
          timestamp: anomaly.timestamp,
          metric: anomaly.metric,
          value: anomaly.value,
          baselineMean: anomaly.baselineMean,
          baselineStdDev: anomaly.baselineStdDev,
          zScore: anomaly.zScore,
          direction: anomaly.direction,
          severity: anomaly.severity,
          reason: anomaly.reason,
        });
        persisted.push(created);
      } catch (error) {
        const code = (error as { code?: string }).code;
        const msg = error instanceof Error ? error.message : String(error);
        if (code === '23505' || msg.toLowerCase().includes('duplicate')) {
          duplicates += 1;
          // Idempotent: fetch existing
          const existing = await this.anomalyRepo.findByAnomalyId(
            organizationId,
            projectId,
            anomaly.anomalyId,
          );
          if (existing) persisted.push(existing);
          else
            this.logger.warn(
              { anomalyId: anomaly.anomalyId },
              'Duplicate anomaly but not found after insert',
            );
        } else {
          throw error;
        }
      }
    }

    this.logger.info(
      { organizationId, projectId, persisted: persisted.length, duplicates },
      'Anomalies persisted',
    );

    return { persisted, duplicates };
  }
}
