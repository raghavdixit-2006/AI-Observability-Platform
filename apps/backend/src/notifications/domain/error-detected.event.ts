export type ErrorDetectionSource = 'ingestion' | 'manual';

/**
 * Raised after the classifier has labelled a message as ERROR. It carries only
 * the fields needed to render an alert; persistence has already happened.
 */
export interface ErrorDetectedEvent {
  organizationId: string;
  projectId: string;
  eventId?: string;
  service: string;
  level: string;
  message: string;
  classification: string;
  confidence: number;
  detectedAt: string;
  source: ErrorDetectionSource;
}
