/**
 * Memory ceilings for the application self-check. These only guard against
 * runaway heap growth inside this process; real infrastructure probes
 * (PostgreSQL / Redis / Kafka) are added by the infrastructure phase.
 */
export const MAX_HEAP_BYTES = 512 * 1024 * 1024;
export const MAX_RSS_BYTES = 768 * 1024 * 1024;
