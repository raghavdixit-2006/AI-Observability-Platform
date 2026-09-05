import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { INCIDENT_REPOSITORY, type IncidentRepository } from '../domain/incident.repository.port';
import type { Incident } from '../domain/incident.entity';
import { decodeCursor, encodeCursor } from '../../telemetry/application/cursor';

const MAX_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_WINDOW_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

export interface RawIncidentListQuery {
  from?: string;
  to?: string;
  status?: string;
  severity?: string;
  cursor?: string;
  limit?: number | string;
}

@Injectable()
export class IncidentsService {
  constructor(
    @Inject(INCIDENT_REPOSITORY)
    private readonly repo: IncidentRepository,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(IncidentsService.name);
  }

  async list(
    organizationId: string,
    projectId: string,
    raw: RawIncidentListQuery,
  ): Promise<{ items: Incident[]; nextCursor: string | null }> {
    const { from, to, status, severity, cursor: cursorStr, limit: rawLimit } = raw;

    let cursor: { timestamp: string; id: string } | undefined;
    if (cursorStr) {
      try {
        cursor = decodeCursor(cursorStr);
      } catch {
        throw new BadRequestException('Invalid cursor');
      }
    }

    let limit = DEFAULT_LIMIT;
    if (rawLimit !== undefined) {
      const parsed = typeof rawLimit === 'string' ? Number(rawLimit) : rawLimit;
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_LIMIT) {
        throw new BadRequestException(`limit must be integer 1-${MAX_LIMIT}`);
      }
      limit = parsed;
    }

    const now = new Date();
    let fromDate: Date | undefined;
    let toDate: Date | undefined;

    if (from && to) {
      fromDate = new Date(from);
      toDate = new Date(to);
      if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
        throw new BadRequestException('Invalid from/to timestamp');
      }
    } else if (from && !to) {
      fromDate = new Date(from);
      toDate = now;
      if (Number.isNaN(fromDate.getTime())) throw new BadRequestException('Invalid from timestamp');
    } else if (!from && to) {
      toDate = new Date(to);
      if (Number.isNaN(toDate.getTime())) throw new BadRequestException('Invalid to timestamp');
      fromDate = new Date(toDate.getTime() - DEFAULT_WINDOW_MS);
    } else if (from || to) {
      // one of them is set but already handled
    } else {
      // No window: use default 24h for filtering, but allow list without window? For incidents, default to 24h
      toDate = now;
      fromDate = new Date(now.getTime() - DEFAULT_WINDOW_MS);
    }

    if (fromDate && toDate) {
      if (fromDate.getTime() >= toDate.getTime()) throw new BadRequestException('from must be before to');
      if (toDate.getTime() - fromDate.getTime() > MAX_WINDOW_MS) throw new BadRequestException('Time range must not exceed 30 days');
    }

    const rows = await this.repo.listByProject(organizationId, projectId, {
      from: fromDate!,
      to: toDate!,
      status: status?.trim() ? status.trim().toUpperCase() : undefined,
      severity: severity?.trim() ? severity.trim().toUpperCase() : undefined,
      cursor,
      limit,
    });

    let nextCursor: string | null = null;
    let items = rows;
    if (rows.length > limit) {
      items = rows.slice(0, limit);
      const last = items[items.length - 1];
      nextCursor = encodeCursor({ timestamp: last.lastSeenAt.toISOString(), id: last.id });
    }

    return { items, nextCursor };
  }

  async findById(organizationId: string, projectId: string, incidentId: string): Promise<Incident> {
    const incident = await this.repo.findById(organizationId, projectId, incidentId);
    if (!incident) throw new NotFoundException('Incident not found');
    return incident;
  }

  async acknowledge(organizationId: string, projectId: string, incidentId: string, userId: string): Promise<Incident> {
    const incident = await this.repo.findById(organizationId, projectId, incidentId);
    if (!incident) throw new NotFoundException('Incident not found');
    if (incident.status === 'ACKNOWLEDGED') return incident;
    if (incident.status === 'RESOLVED') throw new BadRequestException('Cannot acknowledge a resolved incident');
    // OPEN -> ACKNOWLEDGED
    if (incident.status !== 'OPEN') throw new BadRequestException(`Cannot acknowledge incident with status ${incident.status}`);
    const updated = await this.repo.update(organizationId, projectId, incidentId, {
      status: 'ACKNOWLEDGED',
      acknowledgedAt: new Date(),
      acknowledgedBy: userId,
    });
    if (!updated) throw new NotFoundException('Incident not found');
    return updated;
  }

  async resolve(organizationId: string, projectId: string, incidentId: string, userId: string): Promise<Incident> {
    const incident = await this.repo.findById(organizationId, projectId, incidentId);
    if (!incident) throw new NotFoundException('Incident not found');
    if (incident.status === 'RESOLVED') return incident;
    if (incident.status !== 'OPEN' && incident.status !== 'ACKNOWLEDGED') {
      throw new BadRequestException(`Cannot resolve incident with status ${incident.status}`);
    }
    const updated = await this.repo.update(organizationId, projectId, incidentId, {
      status: 'RESOLVED',
      resolvedAt: new Date(),
      resolvedBy: userId,
    });
    if (!updated) throw new NotFoundException('Incident not found');
    return updated;
  }

  async reopen(organizationId: string, projectId: string, incidentId: string, userId: string): Promise<Incident> {
    const incident = await this.repo.findById(organizationId, projectId, incidentId);
    if (!incident) throw new NotFoundException('Incident not found');
    if (incident.status !== 'RESOLVED') throw new BadRequestException('Only resolved incidents can be reopened');
    // RESOLVED -> OPEN, clear resolved fields, keep acknowledged history? Spec says do not automatically restore acknowledged_at unless required; we clear resolved only
    const updated = await this.repo.update(organizationId, projectId, incidentId, {
      status: 'OPEN',
      resolvedAt: null,
      resolvedBy: null,
    });
    if (!updated) throw new NotFoundException('Incident not found');
    // Note: acknowledged_at/by are kept as is per spec "Do not automatically restore acknowledged_at/acknowledged_by unless the existing lifecycle design requires it." We keep them.
    this.logger.info({ incidentId, userId }, 'Incident reopened');
    return updated;
  }
}
