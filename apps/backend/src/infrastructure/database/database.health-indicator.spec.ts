import { DatabaseHealthIndicator } from './database.health-indicator';

describe('DatabaseHealthIndicator', () => {
  const probeMock = { ping: jest.fn() };
  const sessionMock = {
    up: jest.fn().mockReturnValue({ postgres: { status: 'up' } }),
    down: jest
      .fn()
      .mockReturnValue({ postgres: { status: 'down', reason: 'x' } }),
  };
  const healthIndicatorServiceMock = {
    check: jest.fn().mockReturnValue(sessionMock),
  };

  const createIndicator = () =>
    new DatabaseHealthIndicator(probeMock as never, healthIndicatorServiceMock);

  beforeEach(() => {
    probeMock.ping.mockClear().mockResolvedValue(undefined);
    sessionMock.up.mockClear();
    sessionMock.down.mockClear();
    healthIndicatorServiceMock.check.mockClear();
  });

  it('reports up when the Supabase REST root responds', async () => {
    const result = await createIndicator().pingCheck();

    expect(probeMock.ping).toHaveBeenCalledTimes(1);
    expect(healthIndicatorServiceMock.check).toHaveBeenCalledWith('postgres');
    expect(result).toEqual({ postgres: { status: 'up' } });
  });

  it('reports down with a sanitized reason on failure', async () => {
    probeMock.ping.mockRejectedValue(new Error('HTTP 503'));

    const result = await createIndicator().pingCheck('postgres');

    expect(sessionMock.down).toHaveBeenCalledWith({ reason: 'HTTP 503' });
    expect(result).toEqual({
      postgres: { status: 'down', reason: 'x' },
    });
  });
});
