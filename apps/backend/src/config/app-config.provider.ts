import { ConfigService } from '@nestjs/config';
import { AppConfig, APP_CONFIG_NAMESPACE } from './app.configuration';

/**
 * Injection token for the validated application configuration object.
 * Consumers depend on this typed value instead of raw env access.
 */
export const APP_CONFIG = 'APP_CONFIG';

export function appConfigFactory(configService: ConfigService): AppConfig {
  // Configuration was already validated at boot by the Joi schema.
  return configService.getOrThrow<AppConfig>(APP_CONFIG_NAMESPACE);
}
