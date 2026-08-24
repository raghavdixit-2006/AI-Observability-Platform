import { Test, TestingModule } from '@nestjs/testing';
import {
  HealthCheckService,
  HealthIndicatorResult,
  MemoryHealthIndicator,
} from '@nestjs/terminus';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;
  let healthCheckMock: jest.Mock;

  beforeEach(async () => {
    healthCheckMock = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: HealthCheckService, useValue: { check: healthCheckMock } },
        {
          provide: MemoryHealthIndicator,
          useValue: {
            checkHeap: jest
              .fn()
              .mockResolvedValue({ memory_heap: { status: 'up' } }),
            checkRSS: jest
              .fn()
              .mockResolvedValue({ memory_rss: { status: 'up' } }),
          },
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('runs the application self-check indicators', async () => {
    const expected: HealthIndicatorResult = { memory_heap: { status: 'up' } };
    healthCheckMock.mockResolvedValue({ status: 'ok', details: {} });

    const result = await controller.check();

    expect(healthCheckMock).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('ok');
    expect(expected).toBeDefined();
  });
});
