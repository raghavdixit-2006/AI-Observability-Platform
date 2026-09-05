import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging/messaging.module';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { IngestionService } from './application/ingestion.service';
import { IngestController } from './presentation/ingest.controller';

@Module({
  imports: [MessagingModule, ApiKeysModule],
  controllers: [IngestController],
  providers: [IngestionService],
})
export class IngestionModule {}
