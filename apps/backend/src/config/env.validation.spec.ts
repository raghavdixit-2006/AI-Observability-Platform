import { envValidationSchema } from './env.validation';

describe('envValidationSchema', () => {
  const validEnv = {
    NODE_ENV: 'development',
    PORT: 4000,
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-key-123',
    REDIS_URL: 'redis://localhost:6379',
    KAFKA_BROKERS: 'localhost:9092',
    JWT_ACCESS_SECRET: 'test-jwt-access-secret-32-chars-long-1234567890',
    JWT_REFRESH_PEPPER: 'test-jwt-refresh-pepper-32-chars-long-123456',
    API_KEY_PEPPER: 'test-api-key-pepper-32-chars-long-1234567890',
  };

  it('accepts a fully valid environment', () => {
    const { error } = envValidationSchema.validate(validEnv);
    expect(error).toBeUndefined();
  });

  it('fails fast when SUPABASE_URL is missing', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      SUPABASE_URL: undefined,
    });
    expect(error?.message).toMatch(/SUPABASE_URL is required/);
  });

  it('fails fast when SUPABASE_SERVICE_ROLE_KEY is missing', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      SUPABASE_SERVICE_ROLE_KEY: undefined,
    });
    expect(error?.message).toMatch(/SUPABASE_SERVICE_ROLE_KEY is required/);
  });

  it('fails fast when REDIS_URL is missing', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      REDIS_URL: undefined,
    });
    expect(error?.message).toMatch(/REDIS_URL is required/);
  });

  it('fails fast when KAFKA_BROKERS is missing', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      KAFKA_BROKERS: undefined,
    });
    expect(error?.message).toMatch(/KAFKA_BROKERS is required/);
  });

  it('produces a useful error for malformed REDIS_URL', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      REDIS_URL: 'http://not-redis',
    });
    expect(error?.message).toMatch(/REDIS_URL/);
    expect(error?.message).not.toContain('not-redis');
  });

  it('produces a useful error for malformed KAFKA_BROKERS', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      KAFKA_BROKERS: ':::bad',
    });
    expect(error?.message).toMatch(/KAFKA_BROKERS/);
    // broker value appears as part of validation context but should not include secrets
    expect(error?.message).not.toContain('service-role-key');
  });

  it('produces a useful error for malformed SUPABASE_URL', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      SUPABASE_URL: 'not-a-url',
    });
    expect(error?.message).toMatch(/SUPABASE_URL/);
  });

  it('does not expose secret values in validation errors', () => {
    const secret = validEnv.SUPABASE_SERVICE_ROLE_KEY;
    const { error } = envValidationSchema.validate({
      ...validEnv,
      REDIS_URL: 'invalid',
    });
    // Joi errors echo the offending value for some fields, but must never echo secrets
    expect(error?.message).not.toContain(secret);
  });

  it('accepts rediss:// scheme for managed Redis', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      REDIS_URL: 'rediss://default:secret@redis.example.com:6380',
    });
    expect(error).toBeUndefined();
  });

  it('accepts comma-separated Kafka broker lists', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      KAFKA_BROKERS: 'kafka:9092,kafka2:9092,localhost:29092',
    });
    expect(error).toBeUndefined();
  });

  it('fails fast when JWT_ACCESS_SECRET is missing', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      JWT_ACCESS_SECRET: undefined,
    });
    expect(error?.message).toMatch(/JWT_ACCESS_SECRET is required/);
  });

  it('fails fast when JWT_REFRESH_PEPPER is missing', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      JWT_REFRESH_PEPPER: undefined,
    });
    expect(error?.message).toMatch(/JWT_REFRESH_PEPPER is required/);
  });

  it('produces useful error for short JWT secrets', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      JWT_ACCESS_SECRET: 'short',
    });
    expect(error?.message).toMatch(/JWT_ACCESS_SECRET/);
    expect(error?.message).not.toContain('short');
  });

  it('does not expose JWT secrets in validation errors', () => {
    const secret = validEnv.JWT_ACCESS_SECRET;
    const { error } = envValidationSchema.validate({
      ...validEnv,
      JWT_ACCESS_SECRET: 'short',
    });
    expect(error?.message).not.toContain(secret);
  });

  it('fails fast when API_KEY_PEPPER is missing', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      API_KEY_PEPPER: undefined,
    });
    expect(error?.message).toMatch(/API_KEY_PEPPER is required/);
  });

  it('produces useful error for short API_KEY_PEPPER', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      API_KEY_PEPPER: 'short',
    });
    expect(error?.message).toMatch(/API_KEY_PEPPER/);
    expect(error?.message).not.toContain('short');
  });

  describe('mail notifications', () => {
    it('disables email by default and applies safe transport defaults', () => {
      const result = envValidationSchema.validate(validEnv);
      const value = result.value as {
        MAIL_ENABLED: boolean;
        SMTP_PORT: number;
        SMTP_SECURE: boolean;
        MAIL_ALERT_COOLDOWN_SECONDS: number;
        DASHBOARD_URL: string;
      };

      expect(result.error).toBeUndefined();
      expect(value.MAIL_ENABLED).toBe(false);
      expect(value.SMTP_PORT).toBe(587);
      expect(value.SMTP_SECURE).toBe(false);
      expect(value.MAIL_ALERT_COOLDOWN_SECONDS).toBe(300);
      expect(value.DASHBOARD_URL).toBe('http://localhost:3000');
    });

    it('requires SMTP_HOST only when email is enabled', () => {
      const enabled = envValidationSchema.validate({
        ...validEnv,
        MAIL_ENABLED: true,
      });
      expect(enabled.error?.message).toMatch(/SMTP_HOST is required/);

      const enabledFromString = envValidationSchema.validate({
        ...validEnv,
        MAIL_ENABLED: 'true',
      });
      expect(enabledFromString.error?.message).toMatch(/SMTP_HOST is required/);

      const configured = envValidationSchema.validate({
        ...validEnv,
        MAIL_ENABLED: true,
        SMTP_HOST: 'smtp.example.com',
      });
      expect(configured.error).toBeUndefined();
    });

    it('treats an empty MAIL_ENABLED value as disabled', () => {
      const result = envValidationSchema.validate({
        ...validEnv,
        MAIL_ENABLED: '',
      });
      const value = result.value as { MAIL_ENABLED: boolean };

      expect(result.error).toBeUndefined();
      expect(value.MAIL_ENABLED).toBe(false);
    });

    it('rejects a malformed dashboard URL', () => {
      const { error } = envValidationSchema.validate({
        ...validEnv,
        DASHBOARD_URL: 'not-a-url',
      });

      expect(error?.message).toMatch(/DASHBOARD_URL/);
    });

    it('rejects a negative alert cooldown', () => {
      const { error } = envValidationSchema.validate({
        ...validEnv,
        MAIL_ALERT_COOLDOWN_SECONDS: -1,
      });

      expect(error?.message).toMatch(/MAIL_ALERT_COOLDOWN_SECONDS/);
    });
  });
});
