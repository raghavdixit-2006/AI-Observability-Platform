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

  if (appConfig.corsOrigins.length > 0) {
    app.enableCors({
      origin: appConfig.corsOrigins,
      credentials: true,
    });
  }

  await app.listen(appConfig.port, '0.0.0.0');

  const logger = app.get(Logger);
  logger.log(
    `HTTP listener ready on port ${appConfig.port} (${appConfig.environment})`,
  );
}

void bootstrap();
