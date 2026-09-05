import { HealthIndicatorResult } from '@nestjs/terminus';
import { Test, TestingModule } from '@nestjs/testing';
import { HealthCheckService, MemoryHealthIndicator } from '@nestjs/terminus';
import { HealthController } from './health.controller';
import { DatabaseHealthIndicator } from '../infrastructure/database/database.health-indicator';
import { RedisHealthIndicator } from '../infrastructure/redis/redis.health-indicator';
import { KafkaHealthIndicator } from '../infrastructure/kafka/kafka.health-indicator';

describe('HealthController', () => {
  let controller: HealthController;
  let checkMock: jest.Mock;

  beforeEach(async () => {
    checkMock = jest.fn();

    const up = (): HealthIndicatorResult => ({ status: 'up' });
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: HealthCheckService, useValue: { check: checkMock } },
        {
          provide: MemoryHealthIndicator,
          useValue: {
            checkHeap: jest.fn().mockResolvedValue(up()),
            checkRSS: jest.fn().mockResolvedValue(up()),
          },
        },
        {
          provide: DatabaseHealthIndicator,
          useValue: { pingCheck: jest.fn().mockResolvedValue(up()) },
        },
        {
          provide: RedisHealthIndicator,
          useValue: { pingCheck: jest.fn().mockResolvedValue(up()) },
        },
        {
          provide: KafkaHealthIndicator,
          useValue: { clusterCheck: jest.fn().mockResolvedValue(up()) },
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('liveness runs no infrastructure checks', async () => {
    checkMock.mockResolvedValue({ status: 'ok', details: {} });

    const result = await controller.live();

    expect(checkMock).toHaveBeenCalledWith([]);
    expect(result.status).toBe('ok');
  });

  it('readiness gates on memory and all three dependencies', async () => {
    checkMock.mockImplementation((indicators: (() => unknown)[]) => ({
      status: 'ok',
      details: {},
      indicatorCount: indicators.length,
    }));

    const result = (await controller.ready()) as unknown as {
      indicatorCount: number;
    };

    expect(result.indicatorCount).toBe(5);
  });
});
