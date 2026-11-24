import { PinoLogger } from 'nestjs-pino';
import type { Admin, Producer } from 'kafkajs';
import { KafkaConnectionService } from './kafka-connection.service';

describe('KafkaConnectionService', () => {
  let loggerMock: {
    info: jest.Mock;
    error: jest.Mock;
    setContext: jest.Mock;
  };

  const createService = (producer: Partial<Producer>, admin: Partial<Admin>) =>
    new KafkaConnectionService(
      producer as Producer,
      admin as Admin,
      loggerMock as unknown as PinoLogger,
    );

  // Boot fails fast only in production; development tolerates an unavailable
  // dependency. These lifecycle assertions describe the production contract.
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    process.env.NODE_ENV = 'production';
    loggerMock = {
      info: jest.fn(),
      error: jest.fn(),
      setContext: jest.fn(),
    };
  });

  afterAll(() => {
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it('connects producer and admin and verifies the cluster responds', async () => {
    const producer = {
      connect: jest.fn().mockResolvedValue(undefined),
      disconnect: jest.fn(),
    };
    const admin = {
      connect: jest.fn().mockResolvedValue(undefined),
      describeCluster: jest
        .fn()
        .mockResolvedValue({ brokers: [{}, {}], clusterId: 'cluster-1' }),
      disconnect: jest.fn(),
    };
    const service = createService(producer, admin);

    await service.onModuleInit();

    expect(producer.connect).toHaveBeenCalledTimes(1);
    expect(admin.describeCluster).toHaveBeenCalledTimes(1);
    expect(loggerMock.info).toHaveBeenCalled();
  });

  it('wraps connection failures with a clear message', async () => {
    const producer = {
      connect: jest.fn().mockRejectedValue(new Error('connection timeout')),
    };
    const service = createService(producer, {});

    await expect(service.onModuleInit()).rejects.toThrow(
      /Could not connect to Kafka brokers/,
    );
    expect(loggerMock.error).toHaveBeenCalledWith(
      expect.stringContaining('Kafka connection failed'),
    );
  });

  it('disconnects admin and producer on shutdown', async () => {
    const adminDisconnect = jest.fn().mockResolvedValue(undefined);
    const producerDisconnect = jest.fn().mockResolvedValue(undefined);
    const service = createService(
      { disconnect: producerDisconnect },
      { disconnect: adminDisconnect },
    );

    await service.onApplicationShutdown();

    expect(adminDisconnect).toHaveBeenCalledTimes(1);
    expect(producerDisconnect).toHaveBeenCalledTimes(1);
  });
});
