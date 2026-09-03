import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { supabaseClientProvider } from './database.providers';
import { SupabaseDatabaseProbe } from './supabase-database.probe';
import { DatabaseHealthIndicator } from './database.health-indicator';

/**
 * Infrastructure module owning the connection to the Supabase PostgreSQL
 * instance. Consumers import this module and inject SUPABASE_CLIENT.
 */
@Module({
  imports: [TerminusModule],
  providers: [
    supabaseClientProvider,
    SupabaseDatabaseProbe,
    DatabaseHealthIndicator,
  ],
  exports: [supabaseClientProvider, DatabaseHealthIndicator],
})
export class DatabaseModule {}
