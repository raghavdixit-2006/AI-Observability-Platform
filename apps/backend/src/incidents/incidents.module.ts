import { Module } from '@nestjs/common';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { ProjectsModule } from '../projects/projects.module';
import { TelemetryModule } from '../telemetry/telemetry.module';
import { INCIDENT_REPOSITORY } from './domain/incident.repository.port';
import { SupabaseIncidentRepository } from './infrastructure/supabase-incident.repository';
import { IncidentDetectionService } from './application/incident-detection.service';
import { IncidentsService } from './application/incidents.service';
import { IncidentsController } from './presentation/incidents.controller';

@Module({
  imports: [DatabaseModule, AuthModule, UsersModule, OrganizationsModule, ProjectsModule, TelemetryModule],
  controllers: [IncidentsController],
  providers: [
    {
      provide: INCIDENT_REPOSITORY,
      useClass: SupabaseIncidentRepository,
    },
    IncidentDetectionService,
    IncidentsService,
  ],
  exports: [INCIDENT_REPOSITORY, IncidentDetectionService, IncidentsService],
})
export class IncidentsModule {}
