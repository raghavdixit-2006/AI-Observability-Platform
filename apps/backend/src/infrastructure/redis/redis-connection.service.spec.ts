import { PinoLogger } from 'nestjs-pino';
import type { Redis } from 'ioredis';
import { RedisConnectionService } from './redis-connection.service';

describe('RedisConnectionService', () => {
  let loggerMock: {
    info: jest.Mock;
    error: jest.Mock;
    setContext: jest.Mock;
  };

  const createClientStub = (overrides: Partial<Redis> = {}): Redis =>
    ({
      // Every real client must carry an error listener; the lifecycle
      // service registers it in the constructor.
      on: jest.fn(),
      connect: jest.fn().mockResolvedValue(undefined),
      ping: jest.fn().mockResolvedValue('PONG'),
      quit: jest.fn().mockResolvedValue('OK'),
      disconnect: jest.fn(),
      options: { host: 'redis.internal' },
      ...overrides,
    }) as unknown as Redis;

  const createService = (client: Partial<Redis>) =>
    new RedisConnectionService(
      client as Redis,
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

  it('attaches an error listener so runtime drops never crash the process', () => {
    const on = jest.fn();
    createService(createClientStub({ on: on as never }));

    expect(on).toHaveBeenCalledWith('error', expect.any(Function));
  });

  it('connects and verifies reachability with a ping on module init', async () => {
    const connect = jest.fn().mockResolvedValue(undefined);
    const ping = jest.fn().mockResolvedValue('PONG');
    const client = createClientStub({ connect, ping });
    const service = createService(client);

    await service.onModuleInit();

    expect(connect).toHaveBeenCalledTimes(1);
    expect(ping).toHaveBeenCalledTimes(1);
    expect(loggerMock.info).toHaveBeenCalled();
  });

  it('fails the bootstrap when the ping reply is unexpected', async () => {
    const client = createClientStub({
      ping: jest.fn().mockResolvedValue('NOPE'),
    });
    const service = createService(client);

    await expect(service.onModuleInit()).rejects.toThrow(
      /Unexpected Redis PING reply/,
    );
  });

  it('wraps connection failures with the target host', async () => {
    const client = createClientStub({
      connect: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    });
    const service = createService(client);

    await expect(service.onModuleInit()).rejects.toThrow(
      /Could not connect to Redis at redis\.internal/,
    );
    expect(loggerMock.error).toHaveBeenCalled();
    // Background reconnection must not outlive a failed boot.
    const disconnectAfterFailure = (
      client as unknown as { disconnect: jest.Mock }
    ).disconnect;
    expect(disconnectAfterFailure).toHaveBeenCalledTimes(1);
  });

  it('fails the boot when the connection exceeds the startup budget', async () => {
    jest.useFakeTimers();
    try {
      const client = createClientStub({
        connect: jest.fn().mockReturnValue(new Promise(() => {})),
      });
      const service = createService(client);

      const assertion = expect(service.onModuleInit()).rejects.toThrow(
        /no response within 8000ms/,
      );
      await jest.advanceTimersByTimeAsync(8_001);
      await assertion;
      const disconnectOnTimeout = (
        client as unknown as { disconnect: jest.Mock }
      ).disconnect;
      expect(disconnectOnTimeout).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('quits gracefully on shutdown', async () => {
    const quit = jest.fn().mockResolvedValue('OK');
    const disconnect = jest.fn();
    const service = createService(createClientStub({ quit, disconnect }));

    await service.onApplicationShutdown();

    expect(quit).toHaveBeenCalledTimes(1);
    expect(disconnect).not.toHaveBeenCalled();
  });

  it('falls back to a hard disconnect when quit fails', async () => {
    const quit = jest.fn().mockRejectedValue(new Error('not connected'));
    const disconnect = jest.fn();
    const service = createService(createClientStub({ quit, disconnect }));

    await service.onApplicationShutdown();

    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
