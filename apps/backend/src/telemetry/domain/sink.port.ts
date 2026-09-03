import type { NormalizedTelemetryEvent } from './normalized-telemetry.event';

export const NORMALIZED_TELEMETRY_SINK = Symbol('NORMALIZED_TELEMETRY_SINK');

export interface NormalizedSink {
  emit(event: NormalizedTelemetryEvent): Promise<void>;
}
