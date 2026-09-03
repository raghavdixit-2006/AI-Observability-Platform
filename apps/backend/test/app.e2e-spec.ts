import { INestApplication, VersioningType } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { REDIS_CLIENT } from './../src/infrastructure/redis/redis.constants';
import {
  KAFKA_ADMIN,
  KAFKA_PRODUCER,
} from './../src/infrastructure/kafka/kafka.constants';
import { SupabaseDatabaseProbe } from './../src/infrastructure/database/supabase-database.probe';
import { MESSAGE_SUBSCRIBER } from './../src/messaging/messaging.constants';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    // Tests are hermetic: infrastructure clients are replaced by stubs that
    // satisfy the connection lifecycle without any network activity.
    const redisClientStub = {
      on: jest.fn(),
      connect: jest.fn().mockResolvedValue(undefined),
      ping: jest.fn().mockResolvedValue('PONG'),
      quit: jest.fn().mockResolvedValue('OK'),
      disconnect: jest.fn(),
      status: 'ready',
    };
    const kafkaProducerStub = {
      connect: jest.fn().mockResolvedValue(undefined),
      send: jest.fn().mockResolvedValue([]),
      disconnect: jest.fn().mockResolvedValue(undefined),
    };
    const kafkaAdminStub = {
      connect: jest.fn().mockResolvedValue(undefined),
      describeCluster: jest
        .fn()
        .mockResolvedValue({ brokers: [], clusterId: 'e2e-cluster' }),
      disconnect: jest.fn().mockResolvedValue(undefined),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(REDIS_CLIENT)
      .useValue(redisClientStub)
      .overrideProvider(KAFKA_PRODUCER)
      .useValue(kafkaProducerStub)
      .overrideProvider(KAFKA_ADMIN)
      .useValue(kafkaAdminStub)
      // The readiness probe would otherwise issue a real HTTPS request to
      // the placeholder Supabase URL.
      .overrideProvider(SupabaseDatabaseProbe)
      .useValue({ ping: jest.fn().mockResolvedValue(undefined) })
      .overrideProvider(MESSAGE_SUBSCRIBER)
      .useValue({ subscribe: jest.fn().mockResolvedValue(undefined) })
      .compile();

    app = moduleFixture.createNestApplication();
    // Mirror the production bootstrap so routes resolve under /api/v1.
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('/api/v1 (GET) returns the service info envelope', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1')
      .expect(200);

    const body = response.body as {
      success: boolean;
      message: string;
      data: { serviceName: string; environment: string };
    };

    expect(body.success).toBe(true);
    expect(body.message).toBe('');
    expect(body.data.serviceName).toBeDefined();
    expect(body.data.environment).toBeDefined();
  });
});
