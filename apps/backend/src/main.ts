import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { APP_CONFIG } from './config/app-config.provider';
import { AppConfig } from './config/app.configuration';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  // Replay boot-time logs through pino so startup output stays structured.
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();

  const appConfig = app.get<AppConfig>(APP_CONFIG);

  // All public APIs are versioned: /api/v1/...
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  const isWildcard =
    appConfig.corsOrigins.includes('*') || appConfig.corsOrigins.length === 0;

  app.enableCors({
    origin: isWildcard
      ? true
      : (origin, callback) => {
          if (!origin || appConfig.corsOrigins.includes(origin)) {
            callback(null, true);
          } else {
            callback(new Error('Not allowed by CORS'));
          }
        },
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'X-Api-Key',
      'sentry-trace',
      'baggage',
      'X-Request-Id',
    ],
    exposedHeaders: ['X-Request-Id'],
  });

  await app.listen(appConfig.port, '0.0.0.0');

  const logger = app.get(Logger);
  logger.log(
    `HTTP listener ready on port ${appConfig.port} (${appConfig.environment})`,
  );
}

void bootstrap();
