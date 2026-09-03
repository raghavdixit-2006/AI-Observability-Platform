import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { JwtAuthContext } from '../../common/context/request-context';
import { AuthService } from '../application/auth.service';
import { LoginDto } from './dto/login.dto';
import { LogoutDto } from './dto/logout.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('auth')
@UseGuards(JwtAuthGuard)
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(AuthController.name);
  }

  @Public()
  @Post('register')
  async register(@Body() dto: RegisterDto) {
    const user = await this.authService.register({
      email: dto.email,
      password: dto.password,
      displayName: dto.displayName,
    });

    // Never expose password hash
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      createdAt: user.createdAt,
    };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto) {
    const { accessToken, refreshToken, user } = await this.authService.login({
      email: dto.email,
      password: dto.password,
    });

    // Never log tokens
    this.logger.info({ userId: user.id }, 'login success');

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
      },
    };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshDto) {
    const { accessToken, refreshToken } = await this.authService.refresh(
      dto.refreshToken,
    );

    return { accessToken, refreshToken };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body() dto: LogoutDto, @CurrentUser() user: JwtAuthContext) {
    await this.authService.logout(dto.refreshToken);
    this.logger.info({ userId: user.userId }, 'logout');
    return;
  }

  @Get('me')
  async me(@CurrentUser() user: JwtAuthContext) {
    const profile = await this.authService.getProfile(user.userId);

    return {
      id: profile.id,
      email: profile.email,
      displayName: profile.displayName,
      emailVerifiedAt: profile.emailVerifiedAt,
      createdAt: profile.createdAt,
      tokenVersion: profile.tokenVersion,
    };
  }
}
