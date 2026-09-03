import { PinoLogger } from 'nestjs-pino';
import type { Producer } from 'kafkajs';
import { KafkaMessagePublisher } from './kafka-message-publisher';

describe('KafkaMessagePublisher', () => {
  const createPublisher = (send: jest.Mock): KafkaMessagePublisher =>
    new KafkaMessagePublisher(
      { send } as unknown as Producer,
      {
        setContext: jest.fn(),
        debug: jest.fn(),
      } as unknown as PinoLogger,
    );

  it('maps a publish request onto a KafkaJS producer record', async () => {
    const send = jest.fn().mockResolvedValue([]);
    const publisher = createPublisher(send);

    await publisher.publish({
      topic: 'events.test',
      key: 'aggregate-1',
      payload: { id: 1, name: 'test' },
      headers: { 'event-type': 'TestHappened' },
    });

    expect(send).toHaveBeenCalledWith({
      topic: 'events.test',
      messages: [
        {
          key: 'aggregate-1',
          value: JSON.stringify({ id: 1, name: 'test' }),
          headers: { 'event-type': 'TestHappened' },
        },
      ],
    });
  });

  it('propagates producer failures to the caller', async () => {
    const send = jest.fn().mockRejectedValue(new Error('broker down'));
    const publisher = createPublisher(send);

    await expect(
      publisher.publish({ topic: 't', payload: {} }),
    ).rejects.toThrow(/broker down/);
  });
});
