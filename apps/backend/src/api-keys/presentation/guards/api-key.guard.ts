import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { ApiKeysService } from '../../application/api-keys.service';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly apiKeysService: ApiKeysService,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(ApiKeyGuard.name);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      apiKey?: {
        apiKeyId: string;
        projectId: string;
        organizationId: string;
      };
    }>();

    const rawKey =
      request.headers['x-api-key'] ??
      request.headers['X-API-KEY'] ??
      this.extractBearer(
        request.headers['authorization'] ?? request.headers['Authorization'],
      );

    if (!rawKey || typeof rawKey !== 'string' || !rawKey.startsWith('ak_')) {
      throw new UnauthorizedException('Missing API key');
    }

    try {
      const apiKey = await this.apiKeysService.validateRawKey(rawKey);

      // Attach minimal context — never raw key, never hash
      request.apiKey = {
        apiKeyId: apiKey.id,
        projectId: apiKey.projectId,
        organizationId: apiKey.organizationId,
      };

      return true;
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof UnauthorizedException
      ) {
        throw error;
      }
      this.logger.warn('API key validation failed');
      throw new ForbiddenException('Invalid API key');
    }
  }

  private extractBearer(header: string | undefined): string | undefined {
    if (!header) return undefined;
    const [scheme, token] = header.split(' ');
    if (scheme === 'Bearer' && token?.startsWith('ak_')) {
      return token;
    }
    return undefined;
  }
}
