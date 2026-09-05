import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DatabaseConfig } from '../../config/database.configuration';
import { DATABASE_CONFIG_NAMESPACE } from '../../config/database.configuration';

const PROBE_TIMEOUT_MS = 3_000;

/**
 * Connectivity probe for the Supabase PostgreSQL instance. The REST root
 * returns the auto-generated OpenAPI document only when the project is
 * reachable and the key authenticates; anything else means "not ready".
 */
@Injectable()
export class SupabaseDatabaseProbe {
  private readonly url: string;
  private readonly apiKey: string;

  constructor(configService: ConfigService) {
    const config = configService.getOrThrow<DatabaseConfig>(
      DATABASE_CONFIG_NAMESPACE,
    );
    this.url = config.url;
    this.apiKey = config.serviceRoleKey;
  }

  async ping(): Promise<void> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

    try {
      const response = await fetch(`${this.url}/rest/v1/`, {
        headers: {
          apikey: this.apiKey,
          Authorization: `Bearer ${this.apiKey}`,
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
    } finally {
      clearTimeout(timeout);
    }
  }
}
