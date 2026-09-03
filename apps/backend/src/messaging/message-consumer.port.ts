/**
 * Position metadata attached to every delivered message. Carries transport
 * context without leaking KafkaJS types into application code.
 */
export interface DeliveryMetadata {
  topic: string;
  partition: number;
  offset: string;
}

/**
 * Handler contract for feature modules that need to react to messages.
 * Registration happens through MessageSubscriber; no module touches a
 * broker client directly.
 *
 * Error semantics are intentionally minimal for now: infrastructure logs
 * handler failures with position metadata and continues. Retry, dead-letter
 * and redelivery policies are decided together with the event contracts.
 */
export interface MessageHandler<TPayload = unknown> {
  topic: string;
  /** Overrides the default consumer group for this handler. */
  groupId?: string;
  handle(payload: TPayload, metadata: DeliveryMetadata): Promise<void>;
}

export interface MessageSubscriber {
  subscribe(handler: MessageHandler): Promise<void>;
}
