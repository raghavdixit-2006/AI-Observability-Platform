import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { USER_REPOSITORY } from '../../users/domain/user.repository.port';
import type { UserRepository } from '../../users/domain/user.repository.port';
import { TokenService } from '../application/token.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokenService: TokenService,
    @Inject(USER_REPOSITORY)
    private readonly userRepository: UserRepository,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(JwtAuthGuard.name);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();

    const authHeader =
      request.headers['authorization'] ?? request.headers['Authorization'];

    if (!authHeader || typeof authHeader !== 'string') {
      throw new UnauthorizedException('Missing authorization header');
    }

    const [scheme, token] = authHeader.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Invalid authorization header');
    }

    let payload: ReturnType<TokenService['verifyAccessToken']>;
    try {
      payload = this.tokenService.verifyAccessToken(token);
    } catch {
      // Never log token value
      this.logger.warn('Invalid access token presented');
      throw new UnauthorizedException('Invalid or expired token');
    }

    const user = await this.userRepository.findById(payload.sub);
    if (!user) {
      throw new UnauthorizedException('Invalid token');
    }

    // token_version check — immediate revocation without Redis (reviewer §3)
    if (payload.tv !== user.tokenVersion) {
      this.logger.warn({ userId: user.id }, 'Token version mismatch — revoked');
      throw new UnauthorizedException('Token revoked');
    }

    // Attach minimal context (reviewer §7 — keep small)
    (request as Record<string, unknown>).user = {
      type: 'jwt',
      userId: payload.sub,
      email: payload.email,
      jti: payload.jti,
      kid: payload.kid,
      tokenVersion: payload.tv,
    };

    return true;
  }
}
