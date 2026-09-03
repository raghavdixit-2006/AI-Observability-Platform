import type { Redis } from 'ioredis';
import { RedisHealthIndicator } from './redis.health-indicator';

describe('RedisHealthIndicator', () => {
  let pingMock: jest.Mock;
  const sessionMock = {
    up: jest.fn().mockReturnValue({ redis: { status: 'up' } }),
    down: jest.fn().mockReturnValue({ redis: { status: 'down', reason: 'x' } }),
  };
  const healthIndicatorServiceMock = {
    check: jest.fn().mockReturnValue(sessionMock),
  };

  beforeEach(() => {
    pingMock = jest.fn();
    sessionMock.up.mockClear();
    sessionMock.down.mockClear();
    healthIndicatorServiceMock.check.mockClear();
  });

  it('reports up when the server answers PING with PONG', async () => {
    pingMock.mockResolvedValue('PONG');
    const indicator = new RedisHealthIndicator(
      { ping: pingMock } as unknown as Redis,
      healthIndicatorServiceMock,
    );

    await indicator.pingCheck();

    expect(sessionMock.up).toHaveBeenCalledWith();
    expect(healthIndicatorServiceMock.check).toHaveBeenCalledWith('redis');
  });

  it('reports down when the reply is unexpected', async () => {
    pingMock.mockResolvedValue('NOPE');
    const indicator = new RedisHealthIndicator(
      { ping: pingMock } as unknown as Redis,
      healthIndicatorServiceMock,
    );

    await indicator.pingCheck();

    expect(sessionMock.down).toHaveBeenCalledWith({
      reason: 'Unexpected PING reply: NOPE',
    });
  });

  it('reports down when the client throws', async () => {
    pingMock.mockRejectedValue(new Error('connection lost'));
    const indicator = new RedisHealthIndicator(
      { ping: pingMock } as unknown as Redis,
      healthIndicatorServiceMock,
    );

    await indicator.pingCheck();

    expect(sessionMock.down).toHaveBeenCalledWith({
      reason: 'connection lost',
    });
  });
});
