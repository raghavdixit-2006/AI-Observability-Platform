import Joi from 'joi';

/**
 * Fails fast at boot when the process is started with an invalid or missing
 * environment configuration instead of letting misconfiguration surface later
 * at runtime.
 */
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  APP_NAME: Joi.string().trim().min(1).default('ai-observability-backend'),
  PORT: Joi.number().port().default(3000),
  CORS_ORIGIN: Joi.string().allow('').default('http://localhost:3000'),
  LOG_LEVEL: Joi.string()
    .valid('debug', 'info', 'warn', 'error')
    .default('info'),
}).unknown(true);
