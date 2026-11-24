import { Module } from '@nestjs/common';
import { RedisModule } from '../infrastructure/redis/redis.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { ProjectsModule } from '../projects/projects.module';
import { UsersModule } from '../users/users.module';
import { ErrorNotificationService } from './application/error-notification.service';
import { MailService } from './infrastructure/mail.service';

@Module({
  imports: [RedisModule, OrganizationsModule, UsersModule, ProjectsModule],
  providers: [MailService, ErrorNotificationService],
  exports: [MailService, ErrorNotificationService],
})
export class NotificationsModule {}
