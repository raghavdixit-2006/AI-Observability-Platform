import { registerAs } from '@nestjs/config';

export const APP_CONFIG_NAMESPACE = 'app';

export interface AppConfig {
  serviceName: string;
  environment: 'development' | 'test' | 'production';
  port: number;
  corsOrigins: string[];
  logLevel: 'debug' | 'info' | 'warn' | 'error';
}

/**
 * CORS origins are provided as a comma-separated list so that multiple
 * frontends (dashboard, docs) can be whitelisted without extra variables.
 */
export default registerAs(APP_CONFIG_NAMESPACE, (): AppConfig => {
  const environment = process.env.NODE_ENV as AppConfig['environment'];
  const isProduction = environment === 'production';

  return {
    serviceName: process.env.APP_NAME ?? 'ai-observability-backend',
    environment,
    port: Number(process.env.PORT),
    // In production the browser origin must be explicitly configured;
    // a wildcard default would silently disable CORS protection.
    corsOrigins: (
      process.env.CORS_ORIGIN ?? (isProduction ? '' : 'http://localhost:3000')
    )
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    logLevel: process.env.LOG_LEVEL as AppConfig['logLevel'],
  };
});
