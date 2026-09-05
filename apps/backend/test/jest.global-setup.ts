// Runs before any test module is loaded, so the application configuration
// validation sees these values during module compilation. Tests remain
// hermetic: valid-format placeholders only, no request ever reaches Supabase.
export default function globalSetup(): void {
  process.env.SUPABASE_URL ??= 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'e2e-service-role-key';
  // Format-valid placeholder only; the Redis client is stubbed in tests.
  process.env.REDIS_URL ??= 'redis://localhost:6379';
  // Format-valid placeholder only; Kafka clients are stubbed in tests.
  process.env.KAFKA_BROKERS ??= 'localhost:9092';
  // Auth — JWT + refresh pepper (Phase 3.1, hermetic)
  process.env.JWT_ACCESS_SECRET ??=
    'test-jwt-access-secret-32-chars-long-1234567890';
  process.env.JWT_ACCESS_ACTIVE_KID ??= 'v1';
  process.env.JWT_REFRESH_PEPPER ??=
    'test-jwt-refresh-pepper-32-chars-long-123456';
  process.env.API_KEY_PEPPER ??= 'test-api-key-pepper-32-chars-long-1234567890';
}
