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
  // 4000 keeps the backend clear of the Next.js dashboard dev server (3000).
  PORT: Joi.number().port().default(4000),
  CORS_ORIGIN: Joi.string().allow('').default('http://localhost:3000'),
  LOG_LEVEL: Joi.string()
    .valid('debug', 'info', 'warn', 'error')
    .default('info'),

  // Supabase PostgreSQL (managed database; never run Postgres locally).
  SUPABASE_URL: Joi.string()
    .uri({ scheme: ['https'] })
    .required()
    .messages({
      'any.required':
        'SUPABASE_URL is required. Copy .env.example to .env and set it to your Supabase project URL.',
    }),
  SUPABASE_SERVICE_ROLE_KEY: Joi.string().min(1).required().messages({
    'any.required':
      'SUPABASE_SERVICE_ROLE_KEY is required. Use the service_role secret from your Supabase project settings.',
  }),
  SUPABASE_SCHEMA: Joi.string().trim().min(1).default('public'),

  // Redis (cache / rate limiting / temporary state; never primary storage).
  REDIS_URL: Joi.string()
    .uri({ scheme: ['redis', 'rediss'] })
    .required()
    .messages({
      'any.required':
        'REDIS_URL is required. Copy .env.example to .env and set it to your Redis connection URI (redis:// or rediss://).',
      'string.uri':
        'REDIS_URL must be a valid redis:// or rediss:// connection URI.',
    }),

  // Kafka (asynchronous messaging only; never request/response).
  KAFKA_BROKERS: Joi.string()
    .custom((value: string, helpers) => {
      const brokers = String(value)
        .split(',')
        .map((broker) => broker.trim())
        .filter(Boolean);
      if (brokers.length === 0) {
        return helpers.error('any.empty');
      }
      const invalid = brokers.find(
        (broker) => !/^[a-zA-Z0-9.\-_]+(:\d+)?$/.test(broker),
      );
      if (invalid) {
        return helpers.error('string.invalidBroker', { invalid });
      }
      return value;
    })
    .required()
    .messages({
      'any.required':
        'KAFKA_BROKERS is required. Copy .env.example to .env and set it to a comma-separated broker list (e.g. localhost:29092).',
      'string.invalidBroker':
        'KAFKA_BROKERS contains an invalid entry "{{#invalid}}". Expected host or host:port items separated by commas.',
    }),
  KAFKA_CLIENT_ID: Joi.string()
    .trim()
    .min(1)
    .default('ai-observability-backend'),
  KAFKA_GROUP_ID: Joi.string()
    .trim()
    .min(1)
    .default('ai-observability-backend'),

  // Auth — JWT access token signing with kid rotation (Phase 3.1)
  // HS256 with versioned secrets: active secret + optional previous for rotation.
  JWT_ACCESS_SECRET: Joi.string().min(32).required().messages({
    'any.required':
      'JWT_ACCESS_SECRET is required. Generate a 32+ char random secret (e.g. openssl rand -base64 32).',
    'string.min': 'JWT_ACCESS_SECRET must be at least 32 characters.',
  }),
  JWT_ACCESS_ACTIVE_KID: Joi.string().trim().min(1).default('v1'),
  JWT_ACCESS_SECRET_PREVIOUS: Joi.string()
    .min(32)
    .allow('', null)
    .empty('')
    .default(null)
    .messages({
      'string.min':
        'JWT_ACCESS_SECRET_PREVIOUS must be at least 32 characters when set.',
    }),
  JWT_ACCESS_SECRET_PREVIOUS_KID: Joi.string().trim().min(1).default('v0'),
  // Pepper for HMAC-SHA256 of opaque refresh tokens (high-entropy random tokens, not bcrypt)
  JWT_REFRESH_PEPPER: Joi.string().min(32).required().messages({
    'any.required':
      'JWT_REFRESH_PEPPER is required. Generate a 32+ char random pepper (e.g. openssl rand -base64 32).',
    'string.min': 'JWT_REFRESH_PEPPER must be at least 32 characters.',
  }),
  // Pepper for HMAC-SHA256 of API keys (never bcrypt, must be fast for ingestion)
  API_KEY_PEPPER: Joi.string().min(32).required().messages({
    'any.required':
      'API_KEY_PEPPER is required. Generate a 32+ char random pepper (e.g. openssl rand -base64 32).',
    'string.min': 'API_KEY_PEPPER must be at least 32 characters.',
  }),

  // AI — Phase 4.3 explanation layer (optional in test, mock by default)
  AI_PROVIDER: Joi.string().valid('mock', 'gemini').allow('').default('mock'),
  GEMINI_API_KEY: Joi.string().allow('', null).default(null),
  GEMINI_MODEL: Joi.string().trim().min(1).default('gemini-1.5-flash'),
  AI_TIMEOUT_MS: Joi.number().integer().min(1000).max(60000).default(10_000),
  AI_MAX_CONTEXT_KB: Joi.number().integer().min(10).max(200).default(50),

  // ML Service — Log classification (Python FastAPI)
  ML_SERVICE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .default('http://localhost:8000'),
}).unknown(true);
