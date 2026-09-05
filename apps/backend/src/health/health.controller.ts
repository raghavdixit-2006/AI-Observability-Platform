import { Controller, Get, Version } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckResult,
  HealthCheckService,
  MemoryHealthIndicator,
} from '@nestjs/terminus';
import { MAX_HEAP_BYTES, MAX_RSS_BYTES } from './health.constants';
import { DatabaseHealthIndicator } from '../infrastructure/database/database.health-indicator';
import { RedisHealthIndicator } from '../infrastructure/redis/redis.health-indicator';
import { KafkaHealthIndicator } from '../infrastructure/kafka/kafka.health-indicator';

@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly memory: MemoryHealthIndicator,
    private readonly databaseHealth: DatabaseHealthIndicator,
    private readonly redisHealth: RedisHealthIndicator,
    private readonly kafkaHealth: KafkaHealthIndicator,
  ) {}

  /**
   * Liveness: is this process alive? Deliberately independent of
   * infrastructure; a dead Redis does not make the process dead.
   */
  @Get('live')
  @Version('1')
  @HealthCheck()
  live(): Promise<HealthCheckResult> {
    return this.health.check([]);
  }

  /**
   * Readiness: can this instance serve traffic? Gates on the infrastructure
   * dependencies and process memory ceilings.
   */
  @Get('ready')
  @Version('1')
  @HealthCheck()
  ready(): Promise<HealthCheckResult> {
    return this.health.check([
      () => this.memory.checkHeap('memory_heap', MAX_HEAP_BYTES),
      () => this.memory.checkRSS('memory_rss', MAX_RSS_BYTES),
      () => this.databaseHealth.pingCheck('postgres'),
      () => this.redisHealth.pingCheck('redis'),
      () => this.kafkaHealth.clusterCheck('kafka'),
    ]);
  }
}
