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

/**
 * Phase 2E verification: the full infrastructure lifecycle against
 * controllable in-memory doubles. Proves that readiness re-evaluates on
 * every request (a dependency failing while the app is running is detected,
 * and its restoration is recovered) and that shutdown closes everything.
 */
describe('Infrastructure lifecycle (e2e)', () => {
  jest.setTimeout(15000);
  // Mutable dependency state, flipped by tests to simulate outages.
  const state = {
    postgresUp: true,
    redisUp: true,
    kafkaUp: true,
  };

  const spies = {
    redisQuit: jest.fn().mockResolvedValue('OK'),
    redisDisconnect: jest.fn(),
    producerConnect: jest.fn().mockResolvedValue(undefined),
    producerDisconnect: jest.fn().mockResolvedValue(undefined),
    adminDisconnect: jest.fn().mockResolvedValue(undefined),
  };

  const createClientStubs = () => ({
    redisStub: {
      on: jest.fn(),
      connect: jest.fn().mockResolvedValue(undefined),
      ping: jest.fn(() =>
        state.redisUp
          ? Promise.resolve('PONG')
          : Promise.reject(new Error('connection lost')),
      ),
      quit: spies.redisQuit,
      disconnect: spies.redisDisconnect,
      status: 'ready',
    },
    producerStub: {
      connect: spies.producerConnect,
      send: jest.fn(),
      disconnect: spies.producerDisconnect,
    },
    adminStub: {
      connect: jest.fn().mockResolvedValue(undefined),
      describeCluster: jest.fn(() =>
        state.kafkaUp
          ? Promise.resolve({ brokers: [{ nodeId: 1 }], clusterId: 'c1' })
          : Promise.reject(new Error('broker unreachable')),
      ),
      disconnect: spies.adminDisconnect,
    },
    probeStub: {
      ping: jest.fn(() =>
        state.postgresUp
          ? Promise.resolve(undefined)
          : Promise.reject(new Error('HTTP 503')),
      ),
    },
  });

  const bootstrapApp = async (
    moduleFixtureBuilder: () => Promise<TestingModule>,
  ): Promise<INestApplication<App>> => {
    const app = (await moduleFixtureBuilder()).createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.init();
    return app;
  };

  const createTestingModuleWith = async (): Promise<TestingModule> => {
    const stubs = createClientStubs();

    return Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(REDIS_CLIENT)
      .useValue(stubs.redisStub)
      .overrideProvider(KAFKA_PRODUCER)
      .useValue(stubs.producerStub)
      .overrideProvider(KAFKA_ADMIN)
      .useValue(stubs.adminStub)
      .overrideProvider(SupabaseDatabaseProbe)
      .useValue(stubs.probeStub)
      .overrideProvider(MESSAGE_SUBSCRIBER)
      .useValue({ subscribe: jest.fn().mockResolvedValue(undefined) })
      .compile();
  };

  const get = (app: INestApplication<App>, path: string) =>
    request(app.getHttpServer()).get(path);

  const expectReadyAllUp = async (app: INestApplication<App>) => {
    const response = await get(app, '/api/v1/health/ready').expect(200);
    const details = (
      response.body as {
        data: { details: Record<string, { status: string }> };
      }
    ).data.details;

    for (const key of [
      'postgres',
      'redis',
      'kafka',
      'memory_heap',
      'memory_rss',
    ]) {
      expect(details[key]).toMatchObject({ status: 'up' });
    }
  };

  beforeEach(() => {
    state.postgresUp = true;
    state.redisUp = true;
    state.kafkaUp = true;
    Object.values(spies).forEach((spy) => spy.mockClear());
  });

  it('boots healthy: readiness reports every dependency up', async () => {
    const app = await bootstrapApp(createTestingModuleWith);
    await expectReadyAllUp(app);

    const live = await get(app, '/api/v1/health/live').expect(200);
    expect((live.body as { data: { status: string } }).data.status).toBe('ok');

    await app.close();
  });

  it('detects Redis dying mid-run and recovers when it returns', async () => {
    const app = await bootstrapApp(createTestingModuleWith);

    state.redisUp = false;

    await get(app, '/api/v1/health/live').expect(200);
    const downResponse = await get(app, '/api/v1/health/ready').expect(503);
    const downDetails = (
      downResponse.body as {
        error: { details: Record<string, { status: string }> };
      }
    ).error.details;
    expect(downDetails['redis']).toMatchObject({ status: 'down' });
    expect(downDetails['postgres']).toMatchObject({ status: 'up' });
    expect(downDetails['kafka']).toMatchObject({ status: 'up' });

    state.redisUp = true;
    await expectReadyAllUp(app);

    await app.close();
  });

  it('detects Kafka dying mid-run and recovers when it returns', async () => {
    const app = await bootstrapApp(createTestingModuleWith);

    state.kafkaUp = false;
    const downResponse = await get(app, '/api/v1/health/ready').expect(503);
    const downDetails = (
      downResponse.body as {
        error: { details: Record<string, { status: string }> };
      }
    ).error.details;
    expect(downDetails['kafka']).toMatchObject({ status: 'down' });
    expect(downDetails['redis']).toMatchObject({ status: 'up' });

    state.kafkaUp = true;
    await expectReadyAllUp(app);

    await app.close();
  });

  it('detects PostgreSQL dying mid-run and recovers when it returns', async () => {
    const app = await bootstrapApp(createTestingModuleWith);

    state.postgresUp = false;
    const downResponse = await get(app, '/api/v1/health/ready').expect(503);
    const downDetails = (
      downResponse.body as {
        error: { details: Record<string, { status: string }> };
      }
    ).error.details;
    expect(downDetails['postgres']).toMatchObject({ status: 'down' });

    state.postgresUp = true;
    await expectReadyAllUp(app);

    await app.close();
  });

  it('shuts down gracefully closing every connection exactly once', async () => {
    const app = await bootstrapApp(createTestingModuleWith);

    await app.close();

    expect(spies.redisQuit).toHaveBeenCalledTimes(1);
    expect(spies.producerDisconnect).toHaveBeenCalledTimes(1);
    expect(spies.adminDisconnect).toHaveBeenCalledTimes(1);
  });

  it('survives repeated startup/shutdown cycles', async () => {
    for (let cycle = 0; cycle < 2; cycle += 1) {
      const app = await bootstrapApp(createTestingModuleWith);
      await expectReadyAllUp(app);
      await app.close();
    }

    expect(spies.redisQuit).toHaveBeenCalledTimes(2);
    expect(spies.producerDisconnect).toHaveBeenCalledTimes(2);
    expect(spies.adminDisconnect).toHaveBeenCalledTimes(2);
  });
});
