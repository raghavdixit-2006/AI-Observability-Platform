import { Inject, Injectable } from '@nestjs/common';
import {
  HealthIndicatorService,
  type HealthIndicatorResult,
} from '@nestjs/terminus';
import type { Admin } from 'kafkajs';
import { KAFKA_ADMIN } from './kafka.constants';

const CLUSTER_QUERY_TIMEOUT_MS = 3_000;

/**
 * Reports Kafka broker reachability for readiness checks by querying the
 * cluster metadata. Only counts are reported; broker identities and
 * credentials never appear in health output.
 */
@Injectable()
export class KafkaHealthIndicator {
  constructor(
    @Inject(KAFKA_ADMIN) private readonly admin: Admin,
    private readonly healthIndicatorService: HealthIndicatorService,
  ) {}

  async clusterCheck(key = 'kafka'): Promise<HealthIndicatorResult> {
    try {
      // describeCluster() has no per-call timeout option; bound it manually
      // so an unreachable broker cannot stall readiness responses.
      const cluster = await this.describeClusterWithTimeout();
      return this.healthIndicatorService
        .check(key)
        .up({ brokers: cluster.brokers.length });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return this.healthIndicatorService.check(key).down({ reason });
    }
  }

  private describeClusterWithTimeout() {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(new Error(`No response within ${CLUSTER_QUERY_TIMEOUT_MS}ms`)),
        CLUSTER_QUERY_TIMEOUT_MS,
      );
      timer.unref();
    });

    return Promise.race([this.admin.describeCluster(), timeout]);
  }
}
