import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { ApiKeyGuard } from '../../api-keys/presentation/guards/api-key.guard';
import { IngestionService } from '../application/ingestion.service';
import { IngestLogsRequestDto } from './dto/ingest-logs.dto';

@Controller('ingest')
export class IngestController {
  constructor(private readonly ingestionService: IngestionService) {}

  @UseGuards(ApiKeyGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('logs')
  async ingestLogs(
    @Body() dto: IngestLogsRequestDto,
    @Req()
    req: Request & {
      apiKey?: { apiKeyId: string; projectId: string; organizationId: string };
    },
  ) {
    // ApiKeyGuard guarantees apiKey exists; project/organization come only from validated key
    const ctx = req.apiKey!;
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ??
      req.ip;

    const result = await this.ingestionService.ingest(
      {
        apiKeyId: ctx.apiKeyId,
        projectId: ctx.projectId,
        organizationId: ctx.organizationId,
        ip,
      },
      dto.logs,
    );

    // Do not claim downstream processing succeeded
    return result;
  }
}
