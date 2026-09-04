import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { ANOMALY_REPOSITORY, type AnomalyRepository } from '../../telemetry/domain/anomaly.repository.port';
import { INCIDENT_REPOSITORY, type IncidentRepository } from '../domain/incident.repository.port';
import type { Incident } from '../domain/incident.entity';

const CORRELATION_WINDOW_MS = 30 * 60 * 1000; // 30 minutes

const SEVERITY_ORDER: Record<string, number> = {
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
};

function getSeverityLevel(severity: string): number {
  return SEVERITY_ORDER[severity.toUpperCase()] ?? 0;
}

function toIncidentSeverity(anomalySeverity: string): Incident['severity'] {
  return anomalySeverity.toUpperCase() as Incident['severity'];
}

function generateTitle(metric: string, direction: string): string {
  const metricLabel = metric === 'log_volume' ? 'Log volume' : 'Error rate';
  return `${metricLabel} ${direction}`;
}

function generateDescription(
  metric: string,
  direction: string,
  severity: string,
  startedAt: Date,
  lastSeenAt: Date,
  count: number,
): string {
  return `Metric ${metric} ${direction} with severity ${severity} first observed at ${startedAt.toISOString()} last seen at ${lastSeenAt.toISOString()} with ${count} correlated anomalies.`;
}

@Injectable()
export class IncidentDetectionService {
  constructor(
    @Inject(ANOMALY_REPOSITORY)
    private readonly anomalyRepo: AnomalyRepository,
    @Inject(INCIDENT_REPOSITORY)
    private readonly incidentRepo: IncidentRepository,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(IncidentDetectionService.name);
  }

  async detectAndPersist(
    organizationId: string,
    projectId: string,
    from?: string,
    to?: string,
  ): Promise<{ created: Incident[]; updated: Incident[] }> {
    const now = new Date();
    let fromDate: Date;
    let toDate: Date;

    if (from && to) {
      fromDate = new Date(from);
      toDate = new Date(to);
    } else if (from && !to) {
      fromDate = new Date(from);
      toDate = now;
    } else if (!from && to) {
      toDate = new Date(to);
      fromDate = new Date(toDate.getTime() - 24 * 60 * 60 * 1000);
    } else {
      toDate = now;
      fromDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    }

    if (fromDate.getTime() >= toDate.getTime()) return { created: [], updated: [] };

    const anomalies = await this.anomalyRepo.listByProject(organizationId, projectId, {
      from: fromDate,
      to: toDate,
      limit: 1000,
    });

    anomalies.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    const created: Incident[] = [];
    const updated: Incident[] = [];

    for (const anomaly of anomalies) {
      const existing = await this.incidentRepo.findActiveMatchingIncident(
        organizationId,
        projectId,
        anomaly.metric,
        anomaly.direction,
        anomaly.timestamp,
      );

      if (existing) {
        // Idempotency: if anomaly timestamp is not strictly greater than lastSeenAt, it's already processed
        if (anomaly.timestamp.getTime() <= existing.lastSeenAt.getTime()) {
          continue;
        }
        const newLastSeen = anomaly.timestamp;
        const newSeverityLevel = getSeverityLevel(anomaly.severity);
        const existingLevel = getSeverityLevel(existing.severity);
        const newSeverity = newSeverityLevel > existingLevel ? toIncidentSeverity(anomaly.severity) : existing.severity;
        const newCount = existing.anomalyCount + 1;
        const newDescription = generateDescription(
          existing.metric,
          existing.direction,
          newSeverity,
          existing.startedAt,
          newLastSeen,
          newCount,
        );

        const updatedIncident = await this.incidentRepo.update(organizationId, projectId, existing.id, {
          lastSeenAt: newLastSeen,
          severity: newSeverity,
          anomalyCount: newCount,
          description: newDescription,
        });
        if (updatedIncident) updated.push(updatedIncident);
      } else {
        const title = generateTitle(anomaly.metric, anomaly.direction);
        const severity = toIncidentSeverity(anomaly.severity);
        const description = generateDescription(
          anomaly.metric,
          anomaly.direction,
          severity,
          anomaly.timestamp,
          anomaly.timestamp,
          1,
        );
        const createdIncident = await this.incidentRepo.create({
          organizationId,
          projectId,
          title,
          description,
          status: 'OPEN',
          severity,
          metric: anomaly.metric as Incident['metric'],
          direction: anomaly.direction as Incident['direction'],
          startedAt: anomaly.timestamp,
          lastSeenAt: anomaly.timestamp,
          anomalyCount: 1,
        });
        created.push(createdIncident);
      }
    }

    this.logger.info({ organizationId, projectId, created: created.length, updated: updated.length }, 'Incident detection completed');

    return { created, updated };
  }
}
