import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService, ServiceInfo } from './app.service';
import { APP_CONFIG } from './config/app-config.provider';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: APP_CONFIG,
          useValue: {
            serviceName: 'ai-observability-backend',
            environment: 'test',
          },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('service info', () => {
    it('exposes service metadata', () => {
      const info: ServiceInfo = appController.getServiceInfo();
      expect(info.serviceName).toBe('ai-observability-backend');
      expect(info.environment).toBe('test');
      expect(info.uptimeSeconds).toBeGreaterThanOrEqual(0);
    });
  });
});
