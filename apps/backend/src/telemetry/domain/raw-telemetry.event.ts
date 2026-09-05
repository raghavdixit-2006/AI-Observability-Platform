/**
 * Re-export of the ingestion RawTelemetryEvent to avoid duplication.
 * The canonical definition lives in ingestion/domain, telemetry reuses it.
 */
export type { RawTelemetryEvent } from '../../ingestion/domain/raw-telemetry.event';
export { TELEMETRY_RAW_TOPIC } from '../../ingestion/domain/raw-telemetry.event';
