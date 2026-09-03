import { ConfigService } from '@nestjs/config';
import { buildPinoConfig } from './pino.config';

describe('buildPinoConfig', () => {
  const createConfigService = (): ConfigService =>
    ({
      getOrThrow: (namespace: string) => {
        if (namespace === 'app') {
          return {
            serviceName: 'ai-observability-backend',
            environment: 'test',
            port: 4000,
            corsOrigins: [],
            logLevel: 'info',
          };
        }
        throw new Error(`unexpected namespace: ${namespace}`);
      },
    }) as unknown as ConfigService;

  it('redacts credential-carrying headers and body fields', () => {
    const params = buildPinoConfig(createConfigService());
    const pinoHttp = params.pinoHttp as Record<string, unknown>;

    const redact = pinoHttp['redact'] as { paths: string[] };
    expect(redact.paths).toContain('req.headers.authorization');
    expect(redact.paths).toContain('req.headers.cookie');
    expect(redact.paths).toContain('req.headers["x-api-key"]');
    expect(redact.paths).toContain('req.headers.apikey');
    expect(redact.paths).toContain('req.headers["x-supabase-key"]');
    expect(redact.paths).toContain('req.body.serviceRoleKey');
    expect(redact.censor).toBe('[REDACTED]');
  });

  it('suppresses request logging for health probes only', () => {
    const params = buildPinoConfig(createConfigService());
    const pinoHttp = params.pinoHttp as Record<string, unknown>;
    const autoLogging = pinoHttp['autoLogging'] as {
      ignore: (request: { url?: string }) => boolean;
    };

    expect(autoLogging.ignore({ url: '/api/v1/health/live' })).toBe(true);
    expect(autoLogging.ignore({ url: '/api/v1/health/ready' })).toBe(true);
    expect(autoLogging.ignore({ url: '/api/v1/projects' })).toBe(false);
  });

  it('propagates an upstream request id instead of minting a new one', () => {
    const params = buildPinoConfig(createConfigService());
    const pinoHttp = params.pinoHttp as Record<string, unknown>;
    const genReqId = pinoHttp['genReqId'] as (
      request: { headers: Record<string, string | string[]> },
      response: { setHeader: (name: string, value: string) => void },
    ) => string;

    const setHeader = jest.fn();
    const upstreamId = genReqId(
      { headers: { 'x-request-id': 'upstream-trace-1' } },
      { setHeader },
    );

    expect(upstreamId).toBe('upstream-trace-1');
    expect(setHeader).toHaveBeenCalledWith('x-request-id', 'upstream-trace-1');
  });

  it('mints a fresh request id when none is provided', () => {
    const params = buildPinoConfig(createConfigService());
    const pinoHttp = params.pinoHttp as Record<string, unknown>;
    const genReqId = pinoHttp['genReqId'] as (
      request: { headers: Record<string, never> },
      response: { setHeader: (name: string, value: string) => void },
    ) => string;

    const generated = genReqId({ headers: {} }, { setHeader: jest.fn() });

    // UUID v4 shape is enough of a contract; the value must be non-empty.
    expect(generated).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
});
