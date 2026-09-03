import { DefaultTelemetryNormalizer } from './telemetry-normalizer.service';
import type { RawTelemetryEvent } from '../domain/raw-telemetry.event';

function makeRaw(
  overrides: Partial<RawTelemetryEvent> = {},
): RawTelemetryEvent {
  return {
    eventId: '11111111-1111-4111-8111-111111111111',
    ingestionId: '22222222-2222-4222-8222-222222222222',
    organizationId: '00000000-0000-4000-a000-000000000001',
    projectId: '00000000-0000-4000-a000-000000000002',
    apiKeyId: '00000000-0000-4000-a000-000000000003',
    timestamp: new Date().toISOString(),
    ingestedAt: new Date().toISOString(),
    receivedAt: new Date().toISOString(),
    source: { service: 'api', collector: 'api' },
    payload: { level: 'info', message: 'hello' },
    v: 1,
    ...overrides,
  };
}

describe('DefaultTelemetryNormalizer', () => {
  let normalizer: DefaultTelemetryNormalizer;

  beforeEach(() => {
    normalizer = new DefaultTelemetryNormalizer();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2025-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('normalizes level case-insensitively and maps warning/critical/panic', () => {
    expect(
      normalizer.normalize(
        makeRaw({ payload: { level: 'warning', message: 'm' } }),
      ).level,
    ).toBe('warn');
    expect(
      normalizer.normalize(
        makeRaw({ payload: { level: 'WARNING', message: 'm' } }),
      ).level,
    ).toBe('warn');
    expect(
      normalizer.normalize(
        makeRaw({ payload: { level: 'critical', message: 'm' } }),
      ).level,
    ).toBe('fatal');
    expect(
      normalizer.normalize(
        makeRaw({ payload: { level: 'panic', message: 'm' } }),
      ).level,
    ).toBe('fatal');
    expect(
      normalizer.normalize(
        makeRaw({ payload: { level: 'debug', message: 'm' } }),
      ).level,
    ).toBe('debug');
  });

  it('falls back to info for unknown level', () => {
    expect(
      normalizer.normalize(
        makeRaw({ payload: { level: 'VERBOSE', message: 'm' } }),
      ).level,
    ).toBe('info');
    expect(
      normalizer.normalize(
        makeRaw({ payload: { message: 'm' } } as unknown as RawTelemetryEvent),
      ).level,
    ).toBe('info');
  });

  it('preserves client timestamp when inside [ingestedAt-7d, ingestedAt+5m]', () => {
    const ingestedAt = new Date('2025-01-10T00:00:00.000Z').toISOString();
    const client = new Date('2025-01-09T00:00:00.000Z').toISOString(); // within 7d
    const n = normalizer.normalize(
      makeRaw({
        ingestedAt,
        receivedAt: ingestedAt,
        timestamp: client,
      }),
    );
    expect(n.timestamp).toBe(new Date(client).toISOString());
  });

  it('falls back to ingestedAt when timestamp outside window', () => {
    const ingestedAt = new Date('2025-01-10T00:00:00.000Z').toISOString();
    const tooOld = new Date('2025-01-01T00:00:00.000Z').toISOString(); // 9 days before
    const tooFuture = new Date('2025-01-10T00:06:00.000Z').toISOString(); // +6m
    expect(
      normalizer.normalize(
        makeRaw({
          ingestedAt,
          receivedAt: ingestedAt,
          timestamp: tooOld,
        }),
      ).timestamp,
    ).toBe(ingestedAt);
    expect(
      normalizer.normalize(
        makeRaw({
          ingestedAt,
          receivedAt: ingestedAt,
          timestamp: tooFuture,
        }),
      ).timestamp,
    ).toBe(ingestedAt);
  });

  it('falls back to ingestedAt for invalid timestamp', () => {
    const ingestedAt = new Date().toISOString();
    const n = normalizer.normalize(
      makeRaw({
        ingestedAt,
        receivedAt: ingestedAt,
        timestamp: 'not-a-date',
      }),
    );
    expect(n.timestamp).toBe(ingestedAt);
  });

  it('trims and truncates message', () => {
    const long = 'a'.repeat(5000);
    const n1 = normalizer.normalize(
      makeRaw({ payload: { level: 'info', message: '  hello  ' } }),
    );
    expect(n1.message).toBe('hello');
    const n2 = normalizer.normalize(
      makeRaw({ payload: { level: 'info', message: long } }),
    );
    expect(n2.message.length).toBe(4096);
    expect(n2.message.endsWith('…[truncated]')).toBe(true);
    const n3 = normalizer.normalize(
      makeRaw({ payload: { level: 'info', message: '   ' } }),
    );
    expect(n3.message).toBe('(empty)');
  });

  it('normalizes service to lowercase, replaces invalid chars, defaults to unknown', () => {
    expect(
      normalizer.normalize(
        makeRaw({ source: { service: 'API ', collector: 'api' } }),
      ).source.service,
    ).toBe('api');
    expect(
      normalizer.normalize(
        makeRaw({
          source: { service: 'My Service!', collector: 'api' },
        }),
      ).source.service,
    ).toBe('my-service-');
    expect(
      normalizer.normalize(
        makeRaw({ source: { service: '   ', collector: 'api' } }),
      ).source.service,
    ).toBe('unknown');
    expect(
      normalizer.normalize(makeRaw({ source: { collector: 'api' } as never }))
        .source.service,
    ).toBe('unknown');
  });

  it('validates traceId/spanId as 1-64 hex', () => {
    const n1 = normalizer.normalize(
      makeRaw({
        payload: { level: 'info', message: 'm', traceId: 'abc123' },
      }),
    );
    expect(n1.traceId).toBe('abc123');
    const n2 = normalizer.normalize(
      makeRaw({
        payload: { level: 'info', message: 'm', traceId: 'not-hex!' },
      }),
    );
    expect(n2.traceId).toBeUndefined();
    const n3 = normalizer.normalize(
      makeRaw({
        payload: { level: 'info', message: 'm', traceId: 'ABC123' },
      }),
    );
    expect(n3.traceId).toBe('abc123');
  });

  it('limits attributes to 50 sorted keys and truncates values', () => {
    const attrs: Record<string, unknown> = {};
    for (let i = 0; i < 60; i++)
      attrs[`k${i.toString().padStart(2, '0')}`] = 'v';
    attrs['a_long'] = 'a'.repeat(2000);
    const n = normalizer.normalize(
      makeRaw({
        payload: { level: 'info', message: 'm', attributes: attrs },
      }),
    );
    expect(Object.keys(n.attributes!).length).toBe(50);
    expect(n.attributes!['a_long']).toBeDefined();
    expect((n.attributes!['a_long'] as string).length).toBe(1024);
    expect(n.attributes!['k59']).toBeUndefined(); // sorted, first 50 are a_long, k00-k48
  });

  it('drops __proto__ and constructor', () => {
    const n = normalizer.normalize(
      makeRaw({
        payload: {
          level: 'info',
          message: 'm',
          attributes: {
            __proto__: 'evil',
            constructor: 'evil',
            ok: 'yes',
          } as unknown as Record<string, unknown>,
        },
      }),
    );
    expect(n.attributes).toEqual({ ok: 'yes' });
  });

  it('renames spoofed organizationId/projectId/apiKeyId in attributes', () => {
    const n = normalizer.normalize(
      makeRaw({
        payload: {
          level: 'info',
          message: 'm',
          attributes: {
            organizationId: 'attacker-org',
            projectId: 'attacker-proj',
            apiKeyId: 'x',
            keep: 'yes',
          },
        },
      }),
    );
    expect(n.attributes?.organizationId).toBeUndefined();
    expect(n.attributes?.['_original_organizationId']).toBe('attacker-org');
    expect(n.attributes?.['_original_projectId']).toBe('attacker-proj');
    expect(n.organizationId).toBe('00000000-0000-4000-a000-000000000001');
    expect(n.projectId).toBe('00000000-0000-4000-a000-000000000002');
  });

  it('preserves tenant from envelope never from attributes', () => {
    const n = normalizer.normalize(
      makeRaw({
        organizationId: 'org-real',
        projectId: 'proj-real',
        payload: {
          level: 'info',
          message: 'm',
          attributes: { service: 'evil' },
        },
      }),
    );
    expect(n.organizationId).toBe('org-real');
    expect(n.projectId).toBe('proj-real');
  });

  it('is deterministic', () => {
    const raw = makeRaw({
      payload: { level: 'info', message: 'hello', attributes: { b: 2, a: 1 } },
    });
    const n1 = normalizer.normalize(raw);
    const n2 = normalizer.normalize(raw);
    // normalizedAt differs, but other fields should be equal
    expect(n1.eventId).toBe(n2.eventId);
    expect(n1.message).toBe(n2.message);
    expect(n1.attributes).toEqual({ a: 1, b: 2 });
  });
});
