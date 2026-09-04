# Phase 4.3 — AI Anomaly Explanation — Design

> Parent: `PHASE4.2-DESIGN.md` (deterministic anomaly detection), `PHASE4.1-DESIGN.md` (analytics), `PHASE4.0-DESIGN.md` (query).  
> **Principle:** *AI is an explanation/enrichment layer. It does not determine whether an anomaly exists and does not override deterministic anomaly severity or statistical values.*

---

## 1. Problem Statement

Phase 4.2 produces deterministic, statistically grounded anomalies (log volume / error rate, z-score over 7-day baseline). Operators need human-readable hypotheses: *what happened, why likely, what to check next*. Phase 4.3 must enrich each deterministic anomaly with bounded telemetry evidence and a structured LLM explanation without letting the model invent facts or change statistical ground truth.

## 2. Scope

- Reconstruct a single deterministic anomaly from `anomalyId` (hash) within authenticated tenant context
- Collect bounded bucket context (current/previous/next bucket stats, service breakdown, representative logs, error messages, trace IDs)
- Invoke AI provider once per explanation request with strict prompt/evidence separation
- Validate structured AI output and return `{anomaly, explanation}` via existing envelope
- No anomaly table, no persistence, no caching, no autonomous remediation, no vector DB

## 3. Non-Goals

- No anomaly persistence table, no ML/Isolation Forest, no embeddings/vector DB/RAG, no alerting/notifications, no Kafka anomaly topic, no Redis cache, no frontend, no dashboard, no distributed tracing engine, no agentic workflows, no background workers, no streaming

## 4. API Endpoint

```
GET /api/v1/organizations/:orgId/projects/:projectId/anomalies/:anomalyId/explanation
```

- Located in `src/telemetry/presentation/telemetry-anomaly.controller.ts` (new controller `TelemetryAnomalyExplanationController` or extended `TelemetryAnomalyController` with `GET :anomalyId/explanation`)
- No global `GET /anomalies/:id` — violates tenant isolation
- History: `GET /anomalies` remains Phase 4.2; `:anomalyId/explanation` is Phase 4.3
- Response via `TransformInterceptor` → `{success:true, data:{anomaly, explanation}}`

## 5. Authorization

Reuse Phase 4.0/4.1 chain exactly:

```
JwtAuthGuard → OrgMembershipGuard → ProjectScopeGuard → RolesGuard (@Roles('VIEWER'))
```

- `orgId`/`projectId` validated as UUID via `ParseUUIDPipe`; malformed →400
- `anomalyId` validated as 64 hex sha256; malformed →400
- `anomalyId` must resolve ONLY within authenticated `organization_id` + `project_id` context — never global
- VIEWER+ can read; unauth 401, non-member 403, cross-org 403 (via guards), wrong project/org 403
- Never trust `metric/timestamp/severity` from client; only `anomalyId`

## 6. Anomaly Reconstruction

Phase 4.2: `anomalyId = sha256(projectId:timestamp:metric:direction)` hex (64). Implementation in `src/telemetry/application/anomaly-utils.ts:generateAnomalyId` — reused, not duplicated.

Explanation flow:

1. Validate `anomalyId` format
2. Determine candidate bucket: brute-force scan of last 30 days (max window) for all bucket intervals (`1 hour`/`6 hour`/`1 day`), each bucket start truncated to interval, each metric (`log_volume`,`error_rate`) × direction (`spike`,`drop`) → hash compare
   - Generates ≤ ~3112 hashes (720 + 28 + 30 buckets ×4) trivial
   - Covers all anomalies that could have been produced in any 30-day window
3. On hash match, candidate gives `{timestamp, metric, direction, interval}`
4. Re-derive `bucketSize` from interval, compute `bucketEnd = bucket + interval`, `baselineFrom = bucket - 7d`, `baselineTo = bucket`
5. Fetch bucket stats for candidate bucket and baseline via `TelemetryAnalyticsRepository.getBucketStats` (same RPC as 4.2, tenant-scoped)
6. Recompute mean/stddev/zScore for that metric exactly as `TelemetryAnomalyService` (population stddev, zero stddev → ±10)
7. Check `zScore` thresholds, `MIN_VOLUME=10`, `MIN_BASELINE_SAMPLES=6` — if not anomalous, return 404
8. If multiple candidates match (unlikely hash collision), first match wins; hash is strong
9. If no candidate after full scan → 404

This avoids a table but guarantees deterministic existence check; no trust in client-supplied anomaly fields.

## 7. Context Collection

After anomaly confirmed, collect bounded evidence for LLM — all queries scoped `organization_id`+`project_id` + `timestamp >= bucketStart AND timestamp < bucketEnd` (plus previous/next bucket windows).

Context model `AnomalyExplanationContext`:

- `anomaly: Anomaly` (deterministic)
- `bucket: {start, end, interval, bucketSize}`
- `currentBucketStats: {total, errorTotal, errorRate}`
- `previousBucketStats?: {total, errorTotal} | null` (bucket immediately before, same interval)
- `nextBucketStats?: {total, errorTotal} | null` (if not future)
- `serviceBreakdown: Array<{service,count,errorCount}>` for anomalous bucket (from bucket stats grouped by service)
- `representativeLogs: Array<{timestamp, level, message, service, traceId, spanId}>` max 100, prioritized error/fatal first, then recent, truncated message 1000 chars
- `representativeErrorMessages: string[]` max 20 distinct error/fatal messages, truncated 1000
- `traceIds: string[]` max 20 distinct trace_id where not null
- `services: string[]` max 20

Limits: 100 logs, 20 messages, 20 services, 20 traceIds, message 1000 chars, serialized context ≤50KB. If DB has more, select representative samples (error first). Attributes are already sanitized by Phase 3.5B normalizer; no API keys/JWTs/secrets sent.

Repository: new `AnomalyContextRepository` in `src/telemetry/domain/anomaly-context.repository.port.ts` with methods `getSampleLogs`, `getDistinctErrorMessages`, `getDistinctTraceIds`, `getServiceBreakdownForBucket` — implemented in `src/telemetry/infrastructure/supabase-anomaly-context.repository.ts` via Supabase builder (`select` with `eq(organization_id).eq(project_id).gte/lt(timestamp).limit`), never loading unbounded data.

## 8. Context Limits

Documented selection strategy (see §7). Enforced in repository `limit()` and in service trimming (`slice(0,100)` etc., message `slice(0,1000)`). Serialized JSON checked length <50KB else truncated (log warning).

## 9. AI Provider Abstraction

Application port `AIExplanationProvider` in `src/telemetry/application/ports/ai-explanation.provider.port.ts`:

```ts
export interface AIExplanationContext {
  anomaly: Anomaly;
  bucket: {start:Date,end:Date, bucketSize:string};
  current: BucketStats; previous?: BucketStats | null; next?: BucketStats | null;
  serviceBreakdown: ServiceBreakdown[];
  representativeLogs: RepresentativeLog[];
  errorMessages: string[];
  traceIds: string[];
}
export interface AIExplanationResult {
  summary: string; observed: string[]; likelyCauses: string[]; affectedServices: string[]; evidence: string[]; recommendedChecks: string[]; confidence: 'low'|'medium'|'high';
}
export const AI_EXPLANATION_PROVIDER = Symbol('AI_EXPLANATION_PROVIDER');
export interface AIExplanationProvider {
  generateAnomalyExplanation(context: AIExplanationContext): Promise<AIExplanationResult>;
}
```

- Domain/application never imports Gemini SDK
- Infrastructure owns `src/telemetry/infrastructure/ai/gemini-explanation.provider.ts` and `mock-explanation.provider.ts`
- Provider selection via `src/config/ai.configuration.ts` (`AI_PROVIDER=gemini|mock`, `AI_MODEL`, `AI_API_KEY`, `AI_TIMEOUT_MS` 10000, `AI_MAX_CONTEXT_KB` 50) — reuses `ConfigModule` and `env.validation` patterns; test env defaults to `mock`
- `TelemetryModule` provides `AI_EXPLANATION_PROVIDER` via factory that returns `MockProvider` in `test` or when `AI_API_KEY` missing, else `GeminiProvider`

## 10. Prompt / Evidence Boundaries

System prompt (in provider):

> You are an observability analysis assistant. You receive deterministic telemetry facts and statistical anomaly information. You must explain the observed anomaly using ONLY the supplied evidence. Do not invent logs, metrics, services, timestamps, or causes. Clearly distinguish OBSERVED (facts directly present), LIKELY (reasonable hypotheses supported by evidence), UNKNOWN (not available). Do not claim certainty about root cause unless evidence directly supports it.

Context serialization separates:

```
ANOMALY FACTS: {metric, value, baselineMean, baselineStdDev, zScore, direction, severity, timestamp, bucketSize}
TELEMETRY EVIDENCE: {representativeLogs (up to 100), errorMessages (20)}
SERVICE STATISTICS: {serviceBreakdown, current/previous/next bucket totals}
TRACE IDS: [...]
```

Model instructed to return JSON with keys `summary, observed, likelyCauses, affectedServices, evidence, recommendedChecks, confidence` only — never `severity/zScore/anomalyId`.

## 11. Structured Output

Contract `AIExplanationResult` (see §9). Provider validates via `class-validator` DTO:

```ts
class AIExplanationDto {
  @IsString() @MaxLength(1000) summary: string
  @IsArray() @IsString({each:true}) observed: string[]
  ... confidence: IsIn(['low','medium','high'])
}
```

- Uses `plainToInstance` + `validate` — rejects extra fields (`forbidNonWhitelisted`)
- On validation failure → log, throw `ServiceUnavailableException` (5xx) with generic message, do not fabricate

## 12. Output Validation

In provider: `JSON.parse` → `validateDto` → throw if `errors.length>0`. In service: after provider returns, re-validate (defense in depth). Malformed JSON → 5xx.

## 13. Provider Timeout

Reuse AI timeout convention: `AI_TIMEOUT_MS` default 10000ms, configurable via `AI_TIMEOUT_MS` env. Implemented via `AbortController` + `setTimeout`, `Promise.race` with provider fetch. On timeout → log `providerTimeout` with latency, throw `ServiceUnavailableException` ("AI provider timed out").

## 14. Provider Failure Behavior

AI is enrichment, anomaly still exists. For `GET .../explanation`:

- Deterministic anomaly reconstruction failure (not found) → 404
- Provider unavailable / invalid JSON / timeout → 503/5xx per `AllExceptionsFilter` (not 200 with fake explanation), log `providerFailure` with `anomalyId/projectId` but not raw context/secrets, never return `"An anomaly occurred."` generic.

## 15. Security / Privacy

- Tenant isolation enforced at reconstruction (hash brute force includes projectId, bucket stats query scoped org/project)
- No API keys/JWTs/refresh tokens/headers/secrets sent to model — only bounded telemetry fields (`timestamp, level, message (truncated 1000), service, traceId, spanId`)
- Attributes sanitized via Phase 3.5B normalizer (already caps 50 keys, 1024 chars, renames tenant spoof keys); no further PII expansion in this phase
- Tests verify cross-project anomalyId does not resolve

## 16. Testing Strategy

- Unit: anomaly reconstruction (valid id resolves, invalid format 400, nonexistent 404, cross-project 404), context selection limits (100/20/ truncation, error prioritization, service selection with diverse services, previous/next bucket), provider invocation receives only bounded context (<50KB), structured validation (valid → pass, missing field → throw, extra field → throw, invalid confidence → throw), malformed provider JSON → 5xx, timeout → 5xx, successful explanation maps deterministic anomaly facts unchanged
- E2E (mock provider): auth 401, non-member 403, cross-org 403, wrong combo 403, VIEWER/MEMBER/ADMIN/OWNER 200, nonexistent anomaly 404, valid anomaly 200 with envelope `{success:true, data:{anomaly, explanation}}`, response shape validates `anomaly` fields authoritative and `explanation` keys, provider failure (mock throws) → 503
- Mock provider used throughout; no real Gemini key needed; deterministic mock returns canned JSON based on metric

## 17. Known Limitations

- No persistence: anomaly existence depends on current telemetry; if bucket data ages beyond 30-day scan window, explanation will 404 (acceptable for v1; future persistence would fix)
- Brute-force scan of last 30 days (≤3112 hashes) trivial but not indexed; future could store anomalyId → timestamp mapping
- Context is bucket-local; no cross-service distributed trace graph
- No caching, no background jobs, no streaming
- Error messages limited to 1000 chars, context 50KB — long stack traces truncated

## 18. Future Improvements

- Persist anomalies (table with anomalyId primary key) for stable lookup post window
- Add embeddings/vector search for similar historical anomalies (RAG)
- Stream explanation via SSE
- Cache explanations per anomalyId (Redis) with TTL
- Add alerting/notification on anomaly explanation

---

> This phase performs deterministic statistical anomaly detection only. AI-generated explanations are intentionally deferred to Phase 4.3 — wait, this IS Phase 4.3, so: *AI is an explanation/enrichment layer. It does not determine whether an anomaly exists and does not override deterministic anomaly severity or statistical values.*
