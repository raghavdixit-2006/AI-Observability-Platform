import { INestApplication, VersioningType } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { REDIS_CLIENT } from '../src/infrastructure/redis/redis.constants';
import {
  KAFKA_ADMIN,
  KAFKA_PRODUCER,
} from '../src/infrastructure/kafka/kafka.constants';
import { SupabaseDatabaseProbe } from '../src/infrastructure/database/supabase-database.probe';
import { MESSAGE_SUBSCRIBER } from '../src/messaging/messaging.constants';

describe('Health endpoints (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(REDIS_CLIENT)
      .useValue({
        on: jest.fn(),
        connect: jest.fn().mockResolvedValue(undefined),
        ping: jest.fn().mockResolvedValue('PONG'),
        quit: jest.fn().mockResolvedValue('OK'),
        disconnect: jest.fn(),
        status: 'ready',
      })
      .overrideProvider(KAFKA_PRODUCER)
      .useValue({
        connect: jest.fn().mockResolvedValue(undefined),
        send: jest.fn(),
        disconnect: jest.fn().mockResolvedValue(undefined),
      })
      .overrideProvider(KAFKA_ADMIN)
      .useValue({
        connect: jest.fn().mockResolvedValue(undefined),
        describeCluster: jest
          .fn()
          .mockResolvedValue({ brokers: [{ nodeId: 1 }], clusterId: 'c1' }),
        disconnect: jest.fn().mockResolvedValue(undefined),
      })
      // Simulate a PostgreSQL outage so the liveness/readiness split can be
      // asserted end-to-end.
      .overrideProvider(SupabaseDatabaseProbe)
      .useValue({ ping: jest.fn().mockRejectedValue(new Error('HTTP 503')) })
      .overrideProvider(MESSAGE_SUBSCRIBER)
      .useValue({ subscribe: jest.fn().mockResolvedValue(undefined) })
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('liveness stays up regardless of dependency outages', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .expect(200);

    const body = response.body as { data: { status: string } };
    expect(body.data.status).toBe('ok');
  });

  it('readiness reports 503 naming exactly the failed dependencies', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(503);

    const body = response.body as {
      success: boolean;
      // Error responses carry the Terminus report under `error`;
      // `data` stays null per the consistent API envelope.
      error?: {
        status: string;
        details: Record<string, { status: string }>;
      };
    };

    expect(body.success).toBe(false);

    const report = body.error ?? { status: '', details: {} };
    expect(report.status).toBe('error');

    const details = report.details;
    expect(details['postgres']).toMatchObject({ status: 'down' });
    expect(details['redis']).toMatchObject({ status: 'up' });
    expect(details['kafka']).toMatchObject({ status: 'up' });
  });
});
