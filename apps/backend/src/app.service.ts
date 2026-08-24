import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG } from './config/app-config.provider';
import type { AppConfig } from './config/app.configuration';

export interface ServiceInfo {
  serviceName: string;
  environment: string;
  uptimeSeconds: number;
}

@Injectable()
export class AppService {
  constructor(@Inject(APP_CONFIG) private readonly appConfig: AppConfig) {}

  getServiceInfo(): ServiceInfo {
    return {
      serviceName: this.appConfig.serviceName,
      environment: this.appConfig.environment,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }
}
