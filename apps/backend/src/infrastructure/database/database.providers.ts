import { FactoryProvider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from './database.constants';
import type { DatabaseConfig } from '../../config/database.configuration';
import { DATABASE_CONFIG_NAMESPACE } from '../../config/database.configuration';

/**
 * Standalone so generic inference stays on the call site only; annotating the
 * DI factory return type directly makes TypeScript resolve the client
 * generics against the provider contract instead of the constructor options.
 */
function buildSupabaseClient(config: DatabaseConfig) {
  return createClient(config.url, config.serviceRoleKey, {
    auth: {
      // The backend is a long-lived server process; session persistence
      // and token refresh are browser-client concerns only.
      persistSession: false,
      autoRefreshToken: false,
    },
    db: { schema: config.schema },
    realtime: {
      transport: class FakeWebSocket {} as any,
    },
  });
}

/** Concrete server-side Supabase client used across the application. */
export type SupabaseDatabaseClient = ReturnType<typeof buildSupabaseClient>;

/**
 * Builds the server-side Supabase client from validated configuration.
 * The service-role key bypasses Row Level Security, so it must only ever
 * exist inside the backend process and never reach logs or responses.
 */
export const supabaseClientProvider: FactoryProvider<SupabaseDatabaseClient> = {
  provide: SUPABASE_CLIENT,
  inject: [ConfigService],
  useFactory: (configService: ConfigService): SupabaseDatabaseClient => {
    const config = configService.getOrThrow<DatabaseConfig>(
      DATABASE_CONFIG_NAMESPACE,
    );

    return buildSupabaseClient(config);
  },
};
