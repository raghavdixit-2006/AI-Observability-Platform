import type { Admin } from 'kafkajs';
import { KafkaHealthIndicator } from './kafka.health-indicator';

describe('KafkaHealthIndicator', () => {
  let describeClusterMock: jest.Mock;
  const sessionMock = {
    up: jest.fn().mockReturnValue({ kafka: { status: 'up' } }),
    down: jest.fn().mockReturnValue({ kafka: { status: 'down', reason: 'x' } }),
  };
  const healthIndicatorServiceMock = {
    check: jest.fn().mockReturnValue(sessionMock),
  };

  beforeEach(() => {
    describeClusterMock = jest.fn();
    sessionMock.up.mockClear();
    sessionMock.down.mockClear();
    healthIndicatorServiceMock.check.mockClear();
  });

  it('reports up with the broker count when the cluster responds', async () => {
    describeClusterMock.mockResolvedValue({
      brokers: [{}, {}, {}],
      clusterId: 'c1',
    });
    const indicator = new KafkaHealthIndicator(
      { describeCluster: describeClusterMock } as unknown as Admin,
      healthIndicatorServiceMock,
    );

    await indicator.clusterCheck();

    expect(describeClusterMock).toHaveBeenCalledTimes(1);
    expect(sessionMock.up).toHaveBeenCalledWith({ brokers: 3 });
  });

  it('reports down when the metadata query fails', async () => {
    describeClusterMock.mockRejectedValue(new Error('broker unreachable'));
    const indicator = new KafkaHealthIndicator(
      { describeCluster: describeClusterMock } as unknown as Admin,
      healthIndicatorServiceMock,
    );

    await indicator.clusterCheck();

    expect(sessionMock.down).toHaveBeenCalledWith({
      reason: 'broker unreachable',
    });
  });
});
