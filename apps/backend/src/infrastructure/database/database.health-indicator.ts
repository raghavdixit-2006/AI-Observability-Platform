import { Injectable } from '@nestjs/common';
import {
  HealthIndicatorService,
  type HealthIndicatorResult,
} from '@nestjs/terminus';
import { SupabaseDatabaseProbe } from './supabase-database.probe';

/**
 * Reports PostgreSQL (Supabase) reachability for readiness checks.
 * Failure details never include connection credentials.
 */
@Injectable()
export class DatabaseHealthIndicator {
  constructor(
    private readonly probe: SupabaseDatabaseProbe,
    private readonly healthIndicatorService: HealthIndicatorService,
  ) {}

  async pingCheck(key = 'postgres'): Promise<HealthIndicatorResult> {
    try {
      await this.probe.ping();
      return this.healthIndicatorService.check(key).up();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return this.healthIndicatorService.check(key).down({ reason });
    }
  }
}
