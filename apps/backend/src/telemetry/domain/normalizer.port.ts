import type { RawTelemetryEvent } from './raw-telemetry.event';
import type { NormalizedTelemetryEvent } from './normalized-telemetry.event';

export const TELEMETRY_NORMALIZER = Symbol('TELEMETRY_NORMALIZER');

export interface TelemetryNormalizer {
  normalize(raw: RawTelemetryEvent): NormalizedTelemetryEvent;
}
