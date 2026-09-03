/**
 * Application-facing publishing contract. Feature modules depend on this
 * port, never on KafkaJS. Payloads are transport-agnostic; the concrete
 * serialization (JSON) and delivery semantics live in the infrastructure
 * layer and will be finalized together with the event contracts.
 */
export interface PublishRequest {
  topic: string;
  /**
   * Partition ordering hint. Messages sharing a key are delivered to the
   * same partition in order; omit for round-robin distribution.
   */
  key?: string;
  payload: Record<string, unknown>;
  headers?: Record<string, string>;
}

export interface MessagePublisher {
  publish(request: PublishRequest): Promise<void>;
}
