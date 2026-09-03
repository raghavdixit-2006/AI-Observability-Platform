import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import type { EachMessagePayload, Kafka } from 'kafkajs';
import { KafkaConsumerRunner } from './kafka-consumer-runner';

interface CapturedRunOptions {
  eachMessage?: (payload: EachMessagePayload) => Promise<void>;
}

interface ConsumerStub {
  connect: jest.Mock;
  subscribe: jest.Mock;
  run: jest.Mock;
  disconnect: jest.Mock;
}

describe('KafkaConsumerRunner', () => {
  let loggerMock: {
    info: jest.Mock;
    warn: jest.Mock;
    error: jest.Mock;
    setContext: jest.Mock;
  };
  let capturedRun: CapturedRunOptions;

  const createKafkaStub = (): {
    kafka: Kafka;
    consumers: ConsumerStub[];
  } => {
    const consumers: ConsumerStub[] = [];
    const clientFactory = jest.fn().mockImplementation(() => {
      const consumer: ConsumerStub = {
        connect: jest.fn().mockResolvedValue(undefined),
        subscribe: jest.fn().mockResolvedValue(undefined),
        run: jest
          .fn()
          .mockImplementation((options: CapturedRunOptions): Promise<void> => {
            capturedRun = options;
            return Promise.resolve();
          }),
        disconnect: jest.fn().mockResolvedValue(undefined),
      };
      consumers.push(consumer);
      return consumer;
    });
    const kafka = { consumer: clientFactory };

    return { kafka: kafka as unknown as Kafka, consumers };
  };

  const createRunner = (client: Kafka): KafkaConsumerRunner =>
    new KafkaConsumerRunner(
      client,
      {
        getOrThrow: () => ({
          brokers: ['localhost:9092'],
          clientId: 'test',
          groupId: 'default-group',
        }),
      } as unknown as ConfigService,
      loggerMock as unknown as PinoLogger,
    );

  const payloadOf = (value: Buffer | null, offset = '0'): EachMessagePayload =>
    ({
      topic: 'events.test',
      partition: 3,
      message: { offset, value },
    }) as unknown as EachMessagePayload;

  beforeEach(() => {
    loggerMock = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      setContext: jest.fn(),
    };
  });

  it('starts a consumer on the requested topic with the default group', async () => {
    const { kafka, consumers } = createKafkaStub();
    const runner = createRunner(kafka);

    await runner.subscribe({ topic: 'events.test', handle: async () => {} });

    expect(consumers).toHaveLength(1);
    expect(consumers[0].subscribe).toHaveBeenCalledWith({
      topic: 'events.test',
      fromBeginning: false,
    });
  });

  it('delivers decoded payloads and position metadata to the handler', async () => {
    const runner = createRunner(createKafkaStub().kafka);
    const handle = jest.fn().mockResolvedValue(undefined);
    await runner.subscribe({ topic: 'events.test', handle });

    await capturedRun.eachMessage?.(
      payloadOf(Buffer.from(JSON.stringify({ id: 7 }))),
    );

    expect(handle).toHaveBeenCalledWith(
      { id: 7 },
      { topic: 'events.test', partition: 3, offset: '0' },
    );
  });

  it('skips malformed payloads without invoking the handler', async () => {
    const runner = createRunner(createKafkaStub().kafka);
    const handle = jest.fn().mockResolvedValue(undefined);
    await runner.subscribe({ topic: 'events.test', handle });

    await capturedRun.eachMessage?.(payloadOf(Buffer.from('not-json{'), '5'));

    expect(handle).not.toHaveBeenCalled();
    expect(loggerMock.warn).toHaveBeenCalledWith(
      expect.objectContaining({ offset: '5' }),
      'Malformed message payload skipped',
    );
  });

  it('logs handler failures and keeps the consumer alive', async () => {
    const runner = createRunner(createKafkaStub().kafka);
    const handle = jest.fn().mockRejectedValue(new Error('boom'));
    await runner.subscribe({ topic: 'events.test', handle });

    await capturedRun.eachMessage?.(payloadOf(Buffer.from('{}')));

    expect(loggerMock.error).toHaveBeenCalledWith(
      expect.objectContaining({ topic: 'events.test', partition: 3 }),
      'Message handler failed',
    );
  });

  it('disconnects every active consumer on shutdown', async () => {
    const { kafka, consumers } = createKafkaStub();
    const runner = createRunner(kafka);
    await runner.subscribe({ topic: 'a', handle: async () => {} });
    await runner.subscribe({ topic: 'b', handle: async () => {} });

    await runner.onApplicationShutdown();

    for (const consumer of consumers) {
      expect(consumer.disconnect).toHaveBeenCalledTimes(1);
    }
  });
});
