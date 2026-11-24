import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging/messaging.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { ProjectsModule } from '../projects/projects.module';
import { TELEMETRY_NORMALIZER } from './domain/normalizer.port';
import { NORMALIZED_TELEMETRY_SINK } from './domain/sink.port';
import { TELEMETRY_EVENT_REPOSITORY } from './domain/telemetry-event.repository.port';
import { TELEMETRY_ANALYTICS_REPOSITORY } from './domain/analytics.repository.port';
import { ANOMALY_REPOSITORY } from './domain/anomaly.repository.port';
import { TELEMETRY_CLASSIFIER } from './domain/telemetry-classifier.port';
import { TELEMETRY_CLASSIFICATION_REPOSITORY } from './domain/telemetry-classification.repository.port';
import { DefaultTelemetryNormalizer } from './application/telemetry-normalizer.service';
import { RawTelemetryConsumer } from './infrastructure/kafka/raw-telemetry.consumer';
import { NormalizedKafkaSink } from './infrastructure/kafka/normalized-kafka.sink';
import { SupabaseTelemetryEventRepository } from './infrastructure/supabase-telemetry-event.repository';
import { SupabaseTelemetryAnalyticsRepository } from './infrastructure/supabase-telemetry-analytics.repository';
import { SupabaseTelemetryClassificationRepository } from './infrastructure/supabase-telemetry-classification.repository';
import { TelemetryPersistenceService } from './application/telemetry-persistence.service';
import { NormalizedTelemetryConsumer } from './infrastructure/kafka/normalized-telemetry.consumer';
import { TelemetryClassificationConsumer } from './infrastructure/kafka/telemetry-classification.consumer';
import { HttpTelemetryClassifier } from './infrastructure/http-telemetry-classifier';
import { TelemetryQueryService } from './application/telemetry-query.service';
import { TelemetryQueryController } from './presentation/telemetry-query.controller';
import { TelemetryAnalyticsService } from './application/telemetry-analytics.service';
import { TelemetryAnalyticsController } from './presentation/telemetry-analytics.controller';
import { TelemetryAnomalyService } from './application/telemetry-anomaly.service';
import { TelemetryAnomalyController } from './presentation/telemetry-anomaly.controller';
import { ANOMALY_CONTEXT_REPOSITORY } from './domain/anomaly-context.repository.port';
import { SupabaseAnomalyContextRepository } from './infrastructure/supabase-anomaly-context.repository';
import { SupabaseAnomalyRepository } from './infrastructure/supabase-anomaly.repository';
import { AI_EXPLANATION_PROVIDER } from './application/ports/ai-explanation.provider.port';
import { AiExplanationProviderImpl } from './infrastructure/ai/ai-explanation.provider.impl';
import { AnomalyExplanationService } from './application/anomaly-explanation.service';
import { TelemetryAnomalyExplanationController } from './presentation/telemetry-anomaly-explanation.controller';
import { AnomalyPersistenceService } from './application/anomaly-persistence.service';
import { AnomalyQueryService } from './application/anomaly-query.service';
import { LogPredictionService } from './application/log-prediction.service';

@Module({
  imports: [
    MessagingModule,
    DatabaseModule,
    AuthModule,
    UsersModule,
    OrganizationsModule,
    ProjectsModule,
    NotificationsModule,
  ],
  controllers: [
    TelemetryQueryController,
    TelemetryAnalyticsController,
    TelemetryAnomalyController,
    TelemetryAnomalyExplanationController,
  ],
  providers: [
    {
      provide: TELEMETRY_NORMALIZER,
      useClass: DefaultTelemetryNormalizer,
    },
    {
      provide: NORMALIZED_TELEMETRY_SINK,
      useClass: NormalizedKafkaSink,
    },
    {
      provide: TELEMETRY_EVENT_REPOSITORY,
      useClass: SupabaseTelemetryEventRepository,
    },
    {
      provide: TELEMETRY_CLASSIFICATION_REPOSITORY,
      useClass: SupabaseTelemetryClassificationRepository,
    },
    {
      provide: TELEMETRY_ANALYTICS_REPOSITORY,
      useClass: SupabaseTelemetryAnalyticsRepository,
    },
    {
      provide: ANOMALY_CONTEXT_REPOSITORY,
      useClass: SupabaseAnomalyContextRepository,
    },
    {
      provide: ANOMALY_REPOSITORY,
      useClass: SupabaseAnomalyRepository,
    },
    {
      provide: AI_EXPLANATION_PROVIDER,
      useClass: AiExplanationProviderImpl,
    },
    {
      provide: TELEMETRY_CLASSIFIER,
      useClass: HttpTelemetryClassifier,
    },
    HttpTelemetryClassifier,
    SupabaseTelemetryClassificationRepository,
    TelemetryPersistenceService,
    TelemetryQueryService,
    TelemetryAnalyticsService,
    TelemetryAnomalyService,
    AnomalyPersistenceService,
    AnomalyQueryService,
    AnomalyExplanationService,
    LogPredictionService,
    RawTelemetryConsumer,
    NormalizedTelemetryConsumer,
    TelemetryClassificationConsumer,
  ],
  exports: [
    TELEMETRY_NORMALIZER,
    NORMALIZED_TELEMETRY_SINK,
    TELEMETRY_EVENT_REPOSITORY,
    TELEMETRY_CLASSIFICATION_REPOSITORY,
    TELEMETRY_ANALYTICS_REPOSITORY,
    ANOMALY_REPOSITORY,
    TELEMETRY_CLASSIFIER,
    LogPredictionService,
  ],
})
export class TelemetryModule {}
