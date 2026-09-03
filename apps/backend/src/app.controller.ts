import { Controller, Get, Version } from '@nestjs/common';
import { Public } from './common/decorators/public.decorator';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Public()
  @Get()
  @Version('1')
  getServiceInfo() {
    return this.appService.getServiceInfo();
  }
}
