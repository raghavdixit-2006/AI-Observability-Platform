import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import appConfiguration from './config/app.configuration';
import databaseConfiguration from './config/database.configuration';
import redisConfiguration from './config/redis.configuration';
import kafkaConfiguration from './config/kafka.configuration';
import authConfiguration from './config/auth.configuration';
import aiConfiguration from './config/ai.configuration';
import mailConfiguration from './config/mail.configuration';
import { APP_CONFIG, appConfigFactory } from './config/app-config.provider';
import { envValidationSchema } from './config/env.validation';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { buildPinoConfig } from './logging/pino.config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthModule } from './health/health.module';
import { DatabaseModule } from './infrastructure/database/database.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { MessagingModule } from './messaging/messaging.module';
import { CommonModule } from './common/common.module';
import { AuthModule } from './auth/auth.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { ProjectsModule } from './projects/projects.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { IngestionModule } from './ingestion/ingestion.module';
import { TelemetryModule } from './telemetry/telemetry.module';
import { IncidentsModule } from './incidents/incidents.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [
        appConfiguration,
        databaseConfiguration,
        redisConfiguration,
        kafkaConfiguration,
        authConfiguration,
        aiConfiguration,
        mailConfiguration,
      ],
      validationSchema: envValidationSchema,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: buildPinoConfig,
    }),
    CommonModule,
    DatabaseModule,
    RedisModule,
    MessagingModule,
    HealthModule,
    AuthModule,
    OrganizationsModule,
    ProjectsModule,
    ApiKeysModule,
    IngestionModule,
    TelemetryModule,
    IncidentsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_CONFIG,
      useFactory: appConfigFactory,
      inject: [ConfigService],
    },
    // Registered through the DI container so global pipes, filters and
    // interceptors participate in the application context lifecycle.
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        // Strip unknown properties so clients cannot smuggle extra fields
        // into handlers, and reject requests containing unknown fields.
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
  ],
})
export class AppModule {}
