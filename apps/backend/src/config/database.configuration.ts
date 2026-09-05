import { registerAs } from '@nestjs/config';

export const DATABASE_CONFIG_NAMESPACE = 'database';

export interface DatabaseConfig {
  /** Supabase project URL, e.g. https://<project-ref>.supabase.co */
  url: string;
  /**
   * Service-role key of the Supabase project. Treated as a secret: it
   * bypasses Row Level Security and must never be logged or returned.
   */
  serviceRoleKey: string;
  /** Postgres schema exposed through the Supabase REST layer. */
  schema: string;
}

export default registerAs(DATABASE_CONFIG_NAMESPACE, (): DatabaseConfig => ({
  url: process.env.SUPABASE_URL ?? '',
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  schema: process.env.SUPABASE_SCHEMA ?? 'public',
}));
