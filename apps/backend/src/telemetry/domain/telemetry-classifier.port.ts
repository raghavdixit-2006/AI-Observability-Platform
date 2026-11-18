export interface ClassificationResult {
  label: 'ERROR' | 'NON_ERROR';
  isError: boolean;
  confidence: number;
  modelName: string;
  modelVersion: string;
  classifiedAt: string; // ISO8601
  latencyMs: number;
}

export const TELEMETRY_CLASSIFIER = Symbol('TELEMETRY_CLASSIFIER');

export interface TelemetryClassifier {
  classify(message: string): Promise<ClassificationResult>;
}
