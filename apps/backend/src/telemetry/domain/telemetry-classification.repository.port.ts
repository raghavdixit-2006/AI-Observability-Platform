export interface CreateTelemetryClassificationData {
  organizationId: string;
  projectId: string;
  eventId: string;
  modelName: string;
  modelVersion: string;
  classification: 'ERROR' | 'NON_ERROR';
  isError: boolean;
  confidence: number;
  latencyMs: number;
  classifiedAt: Date;
}

export interface TelemetryClassification {
  id: string;
  organizationId: string;
  projectId: string;
  eventId: string;
  modelName: string;
  modelVersion: string;
  classification: 'ERROR' | 'NON_ERROR';
  isError: boolean;
  confidence: number;
  latencyMs: number;
  classifiedAt: Date;
  createdAt: Date;
}

export const TELEMETRY_CLASSIFICATION_REPOSITORY = Symbol(
  'TELEMETRY_CLASSIFICATION_REPOSITORY',
);

export interface TelemetryClassificationRepository {
  create(
    data: CreateTelemetryClassificationData,
  ): Promise<TelemetryClassification>;
  findByProjectAndEventId(
    projectId: string,
    eventId: string,
    organizationId: string,
    modelName?: string,
    modelVersion?: string,
  ): Promise<TelemetryClassification | null>;
}
