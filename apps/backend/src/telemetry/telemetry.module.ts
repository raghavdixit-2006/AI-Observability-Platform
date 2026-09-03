import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging/messaging.module';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { ProjectsModule } from '../projects/projects.module';
import { TELEMETRY_NORMALIZER } from './domain/normalizer.port';
import { NORMALIZED_TELEMETRY_SINK } from './domain/sink.port';
import { TELEMETRY_EVENT_REPOSITORY } from './domain/telemetry-event.repository.port';
import { DefaultTelemetryNormalizer } from './application/telemetry-normalizer.service';
import { RawTelemetryConsumer } from './infrastructure/kafka/raw-telemetry.consumer';
import { NormalizedKafkaSink } from './infrastructure/kafka/normalized-kafka.sink';
import { SupabaseTelemetryEventRepository } from './infrastructure/supabase-telemetry-event.repository';
import { TelemetryPersistenceService } from './application/telemetry-persistence.service';
import { NormalizedTelemetryConsumer } from './infrastructure/kafka/normalized-telemetry.consumer';

@Module({
  imports: [MessagingModule, DatabaseModule, ProjectsModule],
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
    TelemetryPersistenceService,
    RawTelemetryConsumer,
    NormalizedTelemetryConsumer,
  ],
  exports: [
    TELEMETRY_NORMALIZER,
    NORMALIZED_TELEMETRY_SINK,
    TELEMETRY_EVENT_REPOSITORY,
  ],
})
export class TelemetryModule {}
