import { IncomingMessage, ServerResponse } from 'http';
import { ConfigService } from '@nestjs/config';
import { Params } from 'nestjs-pino';
import { AppConfig, APP_CONFIG_NAMESPACE } from '../config/app.configuration';
import { generateRequestId } from '../common/utils/generate-request-id';

/**
 * Header/body paths that must never reach the log output. Anything carrying
 * credentials is censored before serialization (see ENGINEERING_GUIDELINES.md).
 */
const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'req.headers.apikey',
  'req.headers["x-supabase-key"]',
  'req.body.password',
  'req.body.apiKey',
  'req.body.token',
  'req.body.refreshToken',
  'req.body.serviceRoleKey',
  'req.body.accessToken',
];

export function buildPinoConfig(configService: ConfigService): Params {
  const appConfig = configService.getOrThrow<AppConfig>(APP_CONFIG_NAMESPACE);
  // Pretty printing is a developer convenience only; production containers
  // emit raw JSON so log collectors can index fields directly.
  const isProduction = appConfig.environment === 'production';

  return {
    pinoHttp: {
      level: appConfig.logLevel,
      genReqId: (request, response) => {
        // Honor an upstream request id when present so traces can be
        // correlated across services; otherwise mint a new one.
        const incomingId = request.headers['x-request-id'];
        const requestId =
          typeof incomingId === 'string' && incomingId.length > 0
            ? incomingId
            : generateRequestId();
        response.setHeader('x-request-id', requestId);
        return requestId;
      },
      customProps: () => ({
        service: appConfig.serviceName,
        environment: appConfig.environment,
      }),
      serializers: {
        // pino-http attaches the generated request id onto the raw req object.
        request: (request: IncomingMessage & { id?: string }) => ({
          id: request.id,
          method: request.method,
          url: request.url,
        }),
        response: (response: ServerResponse) => ({
          statusCode: response.statusCode,
        }),
      },
      redact: { paths: REDACTED_PATHS, censor: '[REDACTED]' },
      autoLogging: {
        // Health probes are polled continuously; logging each one would
        // drown real operational signals.
        ignore: (request) => request.url?.includes('/health') ?? false,
      },
      transport: isProduction
        ? undefined
        : {
            target: 'pino-pretty',
            options: { singleLine: true },
          },
    },
  };
}
