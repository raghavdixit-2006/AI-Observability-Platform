# ML Phase 2 — Python Classifier Integration Audit & Architecture Design (Final V1)

> **Document Status:** FINAL V1 DESIGN — Approved architecture direction incorporating final review corrections.  
> **Target System:** AI Observability Platform — Telemetry Processing & ML Inference Subsystem  
> **Author:** Antigravity Principal Systems Architect & ML Engineering Team  
> **Date:** November 13, 2026  

---

## 1. Executive Summary & Existing Architecture Audit

### 1.1 Existing Telemetry Pipeline Architecture
The AI Observability Platform executes an asynchronous, event-driven log processing pipeline governed by multi-tenant isolation, clean architectural layering, and bounded delivery guarantees:

$$\text{Client App} \xrightarrow[\text{API Key}]{\text{HTTP POST}} \text{Ingest API} \xrightarrow[\text{key}=\text{projectId}]{\text{telemetry.raw}} \text{Normalizer} \xrightarrow[\text{key}=\text{projectId}]{\text{telemetry.normalized}} \text{Persistence Consumer} \longrightarrow \text{PostgreSQL } (\texttt{telemetry\_events})$$

1. **Ingestion Boundary (`apps/backend/src/ingestion/`)**:
   - `IngestController` validates incoming requests via `ApiKeyGuard`.
   - The authenticated identity (`organizationId`, `projectId`, `apiKeyId`) is derived exclusively from the validated cryptographic API key (`req.apiKey`), never trusted from client request bodies.
   - Batch HTTP payloads are accepted (`202 Accepted`) and fanned out into discrete, immutable `RawTelemetryEvent` (v1) messages on Kafka topic `telemetry.raw`.
   - Each message is keyed by `projectId` to preserve per-project partition ordering (as specified in ADR-0001).

2. **Telemetry Normalizer (`apps/backend/src/telemetry/infrastructure/kafka/raw-telemetry.consumer.ts`)**:
   - Subscribed to `telemetry.raw` under consumer group `telemetry-normalizer`.
   - Executes deterministic, synchronous in-memory transformations via `DefaultTelemetryNormalizer`: standardizes timestamps, normalizes log levels (`debug`, `info`, `warn`, `error`, `fatal`), and truncates messages exceeding 4096 characters to `trimmed.slice(0, 4084) + '…[truncated]'`.
   - Emits canonical `NormalizedTelemetryEvent` (v1) messages to Kafka topic `telemetry.normalized` via `NormalizedKafkaSink` (`key: projectId`).

3. **Telemetry Persistence (`apps/backend/src/telemetry/infrastructure/kafka/normalized-telemetry.consumer.ts`)**:
   - Subscribed to `telemetry.normalized` under consumer group `telemetry-persistence`.
   - Invokes `TelemetryPersistenceService` to persist rows into the PostgreSQL table `telemetry_events` via `SupabaseTelemetryEventRepository`.
   - Idempotency is enforced by the database unique constraint `UNIQUE (project_id, event_id)`, allowing safe absorption of Kafka at-least-once redeliveries.

4. **Kafka Delivery Semantics & ADR-0001 Alignment**:
   - `KafkaConsumerRunner` operates under an at-least-once, auto-committing, log-and-skip strategy.
   - Unparseable or malformed payloads are logged and skipped without blocking partition consumption.
   - In accordance with ADR-0001, no distributed locking, Dead Letter Queues (DLQ), or transactional exactly-once producers are introduced without explicit architecture decisions.

---

## 2. Current Python ML Classifier Assessment

### 2.1 Artifact & Pipeline Characteristics
The machine learning component is located in `ml/log-classifier/`:
- **Model Artifact**: `models/error_classifier.joblib` (20.9 KB).
- **Architecture**: A Scikit-learn `Pipeline` composed of:
  1. `TfidfVectorizer` (lowercase=True, stop_words="english", ngram_range=(1, 2), min_df=2, vocabulary size = 75 features).
  2. `LogisticRegression` (solver="lbfgs", max_iter=1000, penalty="l2", C=1.0, binary classification).
- **Target Classes**: `['ERROR', 'NON_ERROR']`.
- **Dataset Baseline**: Trained on 105 labeled development samples (V1 baseline: 84 train, 21 test).
- **Model Integrity Rule**: The current model artifact and its training dataset are strictly preserved; no retraining or modification is in scope for Phase 2.
- **Note (superseded)**: The architecture and metrics in this section describe the original V1 105-sample artifact audited during Phase 2. The current artifact is documented in `ml/MODEL.md` (1,236 samples, word+character TF-IDF, 91.53% held-out accuracy, 89.32% group-aware CV).

### 2.2 Python API (`ml/log-classifier/src/api.py`) Code Audit

| Evaluation Item | Actual Implementation Finding | Assessment for Service-to-Service |
| :--- | :--- | :--- |
| **Model Loading** | Top-level execution: `pipeline = joblib.load(MODEL_PATH)` | **Loaded once at process startup**. Zero per-request disk I/O overhead. |
| **Path Robustness** | `Path(__file__).resolve().parent.parent / "models" / "error_classifier.joblib"` | **Robust**. Completely independent of current working directory (`CWD`). |
| **Thread Safety** | Scikit-learn `Pipeline.predict` and `predict_proba` are stateless, read-only transformations | **Thread-safe for concurrent read-only inference** across requests. |
| **FastAPI Concurrency** | Route defined with synchronous `def predict(...)` (not `async def`) | **Safe**. FastAPI offloads synchronous `def` endpoints to the Starlette worker threadpool, avoiding blocking the main event loop. |
| **Health Check** | `GET /health` returns status, model file name, and classes | **Ready**. Ideal for container liveness/readiness probes. |
| **Request Validation** | Pydantic `PredictRequest(message: str = Field(..., min_length=1))` + `msg.strip()` check | **Partial**. Rejects empty/whitespace strings (400). Pydantic must enforce `max_length=4096`. |
| **Error Handling** | Raises `HTTPException(400)` on empty text; unhandled exceptions yield 500 | **Basic**. Lacks structured error payloads or error codes. |
| **Timeout Handling** | No internal request deadline configured | **Caller Dependent**. Caller must enforce timeouts (e.g. `AbortController` at 3000ms). |

### 2.3 Model Regularization & Confidence Semantics
In `train.py` and `api.py`:
- **Model Regularization**: The classifier initializes `LogisticRegression(max_iter=1000)`. In Scikit-learn, this employs **L2 regularization (Ridge penalty) with default $C=1.0$** and L-BFGS optimization. It is an L2-regularized linear model, not an unregularized loss model.
- **Confidence Computation**:
  ```python
  pred = pipeline.predict([msg])[0]
  idx = list(pipeline.classes_).index(pred)
  conf = float(pipeline.predict_proba([msg])[0][idx])
  ```
- **Semantic Meaning of Confidence**:
  - The probability output from `predict_proba()` is computed via the logistic sigmoid function $\sigma(z) = \frac{1}{1 + e^{-z}}$ applied to the decision boundary score $z = w^T x + b$.
  - **It is a model-estimated posterior probability, NOT a calibrated probability or a guaranteed correctness measure**:
    - The model has not undergone Platt scaling or isotonic calibration.
    - In the original V1 audit, the reported `NON_ERROR` recall of 16.67% was derived from **only 6 test examples** in a 21-sample split. That figure is historical and no longer describes the current model; see `ml/MODEL.md` for current metrics (248 held-out samples, `NON_ERROR` recall 87.90%).
    - Confidence reflects the sample's geometric distance from the hyperplane in the 75-dimensional TF-IDF space under $L2$ penalty. It must be interpreted by downstream systems as an uncalibrated heuristic score.

---

## 3. V1 Integration Architecture & Inference Strategy

### 3.1 Topology Selection: Independent Consumer to Database
The system implements an independent classification consumer that reads `telemetry.normalized` and writes directly to `telemetry_classifications`:

```
telemetry.raw ---> Normalizer Consumer ---> telemetry.normalized ---> Persistence Consumer ---> PostgreSQL (telemetry_events)
                                                    |
                                                    +---> Classification Consumer ---> [HTTP POST /predict :8000] ---> PostgreSQL (telemetry_classifications)
```

- **Pipeline-Stage Decoupling**: If the Python ML service fails, times out, or crashes, the `telemetry-persistence` consumer continues inserting logs at full speed without delay or data loss.
- **Shared Infrastructure Awareness**: The classification consumer shares the Kafka cluster, Node.js process runtime, and Supabase PostgreSQL instance with the core platform. Resource isolation applies to application failure modes, not underlying shared physical infrastructure.

### 3.2 V1 Single-Message Inference Strategy
For V1, **inference is strictly single-message via the existing `POST /predict` endpoint**:
1. **No Batch Endpoint in V1**: `POST /predict/batch` is excluded from the V1 implementation roadmap.
2. **Consumer Mechanics**: `KafkaConsumerRunner` processes messages one by one using KafkaJS `eachMessage`. Because each message is dispatched individually to `handle()`, introducing an HTTP batch endpoint without an in-memory batching buffer would still result in exactly 1 HTTP call per message (passing an array of length 1).
3. **No In-Memory Microbatching in V1**: Introducing in-memory microbatching buffers in Node.js creates severe operational risks:
   - Buffer loss on process crash before flush.
   - Complicated offset commit tracking across batched items.
   - Timer-based flush contention during shutdown.
4. **Criterion for Reconsidering Batching in Later Phases**:
   Batch inference (via KafkaJS `eachBatch` or a microbatching buffer) will only be evaluated in a future phase if production telemetry demonstrates that:
   - Sustained per-partition ingestion rate exceeds 150 logs/second, AND
   - Single-request HTTP round-trip latency ($\approx 10-20\text{ms}$) creates persistent consumer lag that cannot be cleared by partition scaling.

### 3.3 Exclusion of `telemetry.classified` Topic in V1
A dedicated Kafka topic `telemetry.classified` is **excluded from V1**:
- **No Downstream Consumers**: In V1, no alerting or streaming service consumes classified logs.
- **Dual-Write Consistency Prevention**: Publishing to Kafka and writing to PostgreSQL simultaneously creates dual-write inconsistency risks unless backed by an Outbox pattern or 2PC.
- **Authoritative Store**: `public.telemetry_classifications` is the sole, authoritative persistent output for V1.

---

## 4. End-to-End System Architecture Diagram (V1)

```mermaid
flowchart TD
    subgraph Ingestion Layer
        App[Client Application] -->|HTTP POST logs| IngestAPI["IngestController (ApiKeyGuard)"]
        IngestAPI -->|Publish key: projectId| KafkaRaw[("Kafka: telemetry.raw")]
    end

    subgraph Normalization Layer
        KafkaRaw -->|Consumer Group: telemetry-normalizer| RawConsumer["RawTelemetryConsumer"]
        RawConsumer -->|In-Memory Transform| Normalizer["DefaultTelemetryNormalizer"]
        Normalizer -->|Publish key: projectId| KafkaNorm[("Kafka: telemetry.normalized")]
    end

    subgraph Core Persistence Path [Pipeline Decoupled]
        KafkaNorm -->|Consumer Group: telemetry-persistence| NormConsumer["NormalizedTelemetryConsumer"]
        NormConsumer -->|Append-Only Insert| DBLogs[("PostgreSQL: telemetry_events")]
    end

    subgraph ML Enrichment Path [Pipeline Decoupled]
        KafkaNorm -->|Consumer Group: telemetry-classifier| ClassConsumer["TelemetryClassificationConsumer"]
        ClassConsumer -->|HTTP POST /predict| MLClient["HttpTelemetryClassifier"]
        MLClient -->|Internal HTTP :8000| FastAPI["FastAPI ML Service (Scikit-learn)"]
        FastAPI -->|Prediction Result| MLClient
        MLClient -->|Inference Result| ClassConsumer
        ClassConsumer -->|Idempotent Insert| DBClass[("PostgreSQL: telemetry_classifications")]
    end

    classDef core fill:#2563eb,stroke:#1d4ed8,color:#ffffff;
    classDef ml fill:#059669,stroke:#047857,color:#ffffff;
    classDef storage fill:#374151,stroke:#1f2937,color:#ffffff;
    classDef queue fill:#d97706,stroke:#b45309,color:#ffffff;

    class IngestAPI,RawConsumer,NormConsumer core;
    class ClassConsumer,MLClient,FastAPI ml;
    class DBLogs,DBClass storage;
    class KafkaRaw,KafkaNorm queue;
```

---

## 5. Event Contract & Data Schema Verification

### 5.1 Verification of `NormalizedTelemetryEvent` Contract
Inspection of [`apps/backend/src/telemetry/domain/normalized-telemetry.event.ts`](file:///d:/programming/AI-Observability-Platform/apps/backend/src/telemetry/domain/normalized-telemetry.event.ts) confirms the exact canonical schema produced by the normalizer:

```typescript
export interface NormalizedTelemetryEvent {
  eventId: string; // uuid v4
  ingestionId: string; // uuid v4
  organizationId: string; // uuid
  projectId: string; // uuid
  timestamp: string; // ISO8601 (normalized event time)
  ingestedAt: string; // ISO8601 (server ingestion time)
  normalizedAt: string; // ISO8601 (normalizer execution time)
  source: {
    service: string; // varchar(64)
    ip?: string; // string
    collector: string; // "api"
  };
  level: 'debug' | 'info' | 'warn' | 'error' | 'fatal';
  message: string; // normalized string, maximum 4096 characters
  traceId?: string; // optional string (<= 64 chars)
  spanId?: string; // optional string (<= 64 chars)
  attributes?: Record<string, unknown>; // optional jsonb
  v: 1; // schema version
}
```

### 5.2 Field Attribution & Classification Output Contract
The classification output contract strictly separates inherited telemetry fields from ML-generated metadata:

```typescript
export interface TelemetryClassificationOutput {
  // Inherited Telemetry Envelope Identifiers
  organizationId: string;
  projectId: string;
  eventId: string;

  // ML-Generated Classification Results (Produced by Inference)
  classification: 'ERROR' | 'NON_ERROR';
  isError: boolean;
  confidence: number; // Uncalibrated posterior probability in range [0.5000, 1.0000]
  modelName: string; // e.g. "log-classifier"
  modelVersion: string; // e.g. "1.0.0"
  latencyMs: number;
  classifiedAt: Date;
}
```

---

## 6. Database Integrity, Schema Design & Tenant Consistency

### 6.1 Tenant Integrity & Foreign Key Evaluation
Inspection of [`20260901000001_create_projects.sql`](file:///d:/programming/AI-Observability-Platform/apps/backend/supabase/migrations/20260901000001_create_projects.sql) confirms:
- `public.projects` enforces `organization_id uuid not null references public.organizations(id) on delete restrict`.
- Every project is strictly bound to an organization.

#### Comparison of Tenant Consistency Enforcement Options
1. **Option A: Composite Foreign Key**:
   - `FOREIGN KEY (project_id, organization_id) REFERENCES public.projects(id, organization_id)`.
   - Requires adding `ALTER TABLE public.projects ADD CONSTRAINT projects_id_org_unique UNIQUE (id, organization_id);`.
   - *Trade-off*: Provides engine-level relational enforcement, but introduces cross-table schema migrations on `projects` and deviates from all other platform tables.
2. **Option B: Established Platform Pattern (Recommended for V1)**:
   - Separate foreign keys: `project_id references public.projects(id)` and `organization_id references public.organizations(id)`.
   - Tenant isolation is strictly enforced upstream at the API gateway via `ApiKeyGuard` (which cryptographically binds `organizationId` to `projectId`), in repository queries (`WHERE project_id = :p AND organization_id = :o`), and in the persistence consumer.
   - *Recommendation*: **Option B is recommended for V1**. It provides robust integrity without unnecessary schema alterations on `projects`, matching the established design of `telemetry_events`, `api_keys`, and `incidents`.

### 6.2 Concurrent Consumer Ordering & Orphan Classifications
- **Out-of-Order Execution**: Because `telemetry-persistence` and `telemetry-classifier` consume `telemetry.normalized` concurrently, classification may commit to `telemetry_classifications` before `telemetry-persistence` commits to `telemetry_events`.
- **Foreign Key Invariant**: `telemetry_classifications.event_id` **MUST NOT** declare a database foreign key constraint referencing `telemetry_events.event_id`. Doing so would cause random constraint violation failures whenever classification finishes first.
- **Orphan Classification Policy**:
  - An orphan classification is a row in `telemetry_classifications` whose matching `telemetry_events` row failed to persist.
  - **Policy**: **No automatic orphan deletion in V1**. Orphan classifications indicate potential persistence failures in the primary pipeline and must not be silently purged.
  - **Diagnostic Reconciliation Query**:
    ```sql
    SELECT c.id, c.organization_id, c.project_id, c.event_id, c.created_at
    FROM public.telemetry_classifications c
    LEFT JOIN public.telemetry_events e
      ON c.project_id = e.project_id AND c.event_id = e.event_id
    WHERE e.id IS NULL
      AND c.created_at < now() - interval '1 hour';
    ```
  - This query functions strictly as an operational diagnostic tool to detect persistence anomalies.

### 6.3 Elimination of Redundant Indexes
In PostgreSQL B-tree indexing, a composite index on `(project_id, event_id, model_name, model_version)` satisfies queries filtering by `WHERE project_id = ... AND event_id = ...` as leading columns.  
A separate index on `(project_id, event_id)` is **100% redundant** and is omitted.

### 6.4 Authoritative Database Schema (`telemetry_classifications`)

```sql
create table if not exists public.telemetry_classifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  event_id uuid not null,
  model_name varchar(64) not null default 'log-classifier',
  model_version varchar(32) not null default '1.0.0',
  classification varchar(16) not null check (classification in ('ERROR', 'NON_ERROR')),
  is_error boolean not null,
  confidence numeric(5, 4) not null check (confidence >= 0.0000 and confidence <= 1.0000),
  latency_ms integer not null default 0,
  classified_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Idempotency constraint and leading prefix lookup for (project_id, event_id):
create unique index if not exists telemetry_classifications_event_model_unique
  on public.telemetry_classifications (project_id, event_id, model_name, model_version);

-- Tenant-scoped time-series index for filtering:
create index if not exists telemetry_classifications_org_project_classified_at_idx
  on public.telemetry_classifications (organization_id, project_id, classified_at desc);
```

---

## 7. Strict Classification Status Semantics & Storage Limitations

### 7.1 Database Persistence Scope
- **Only successful model predictions are persisted in `telemetry_classifications`**.
- Skipped events (empty messages, malformed payloads) and failed inferences (HTTP timeouts, 503 errors) are tracked **exclusively through application logs and runtime metrics**, NOT through durable database status records.
- The database **does NOT track** `SKIPPED` or `INFERENCE_FAILED` states.

### 7.2 Interpreting the Absence of a Classification Record
Because only successful classifications are stored, if an event in `telemetry_events` has no corresponding row in `telemetry_classifications`, its absence can signify:
1. **In-Flight / Consumer Lag**: The event is queued in Kafka and has not yet been processed by `telemetry-classifier`.
2. **Skipped Event**: The log message was empty, whitespace-only, or normalized to `'(empty)'`.
3. **Inference Failure**: The ML service was unavailable, timed out, or returned an error after bounded retries.

Distinguishing between skipped and failed events requires inspecting application metrics (`telemetry_classification_skipped_total`, `telemetry_classification_failed_total`) or log traces.

### 7.3 Message Length Bounds
- In `DefaultTelemetryNormalizer`, all messages are clamped to a maximum of 4096 characters (`trimmed.slice(0, 4084) + '…[truncated]'`).
- The ML classifier receives messages $\le 4096$ characters.
- If an un-normalized raw message $> 4096$ characters reaches the client, it is clamped to 4096 characters before passing to the vectorizer, preserving memory and compute bounds.

---

## 8. Kafka Delivery, ADR-0001 & Retry Timing Analysis

### 8.1 KafkaJS Execution & Offset Commit Mechanics
Inspection of [`kafka-consumer-runner.ts`](file:///d:/programming/AI-Observability-Platform/apps/backend/src/infrastructure/kafka/kafka-consumer-runner.ts) defines the execution model:
1. **Sequential Partition Processing**: KafkaJS invokes `eachMessage` sequentially per partition.
2. **Commit Timing**:
   - `eachMessage` invokes `await handler.handle(decoded, metadata)`.
   - `handler.handle()` performs HTTP inference and the database write.
   - When `handler.handle()` resolves, `eachMessage` completes and KafkaJS marks the offset for auto-commit.
   - **The offset commit occurs strictly AFTER the database write**.
3. **Crash Recovery & Idempotency**:
   - If the container crashes after the database insert succeeds but before offset commit, Kafka redelivers the message on restart.
   - The consumer re-processes the event and attempts insert.
   - The database unique constraint `(project_id, event_id, model_name, model_version)` catches the duplicate (`23505`) and treats it as an idempotent success (`duplicate: true`), returning without error.
   - KafkaJS then commits the offset cleanly.

### 8.2 Safe Retry Timing & Heartbeat Reconcile
Inspection of `kafka.providers.ts` and KafkaJS defaults establishes:
- KafkaJS default `sessionTimeout`: 30,000ms (30s).
- KafkaJS default `heartbeatInterval`: 3,000ms (3s).
- **HTTP Client Retry Timing**:
  - `timeoutMs`: 3,000ms per attempt.
  - Maximum attempts: 2 (1 initial + 1 retry).
  - Backoff interval: 150ms.
- **Worst-Case Processing Duration Calculation**:
  $$\text{Worst-Case Latency} = 3000\text{ms (Attempt 1)} + 150\text{ms (Backoff)} + 3000\text{ms (Attempt 2)} + 50\text{ms (DB Insert)} \approx 6,200\text{ms}$$
- **Heartbeat & Session Safety**:
  - $6.2\text{s}$ is well below the $30\text{s}$ `sessionTimeout`.
  - Because Node.js waits asynchronously on `fetch` timers and `setTimeout` without blocking the event loop, KafkaJS background heartbeats continue firing every $3\text{s}$ as scheduled.
  - Message consumption on that specific partition is paused for the $6.2\text{s}$ duration, preventing consumer rebalances while allowing transient network glitches to clear.
- **Permanent Failure Handling**:
  - If both attempts fail, the consumer catches the error, increments `telemetry_classification_failed_total`, logs the failure with `eventId`, and returns.
  - The error is not rethrown; KafkaJS commits the offset (log-and-skip per ADR-0001).

---

## 9. Unclassified Event Backfill Query (V2 Specification)

> [!NOTE]  
> *Specification only. The backfill script is not implemented in V1.*

To recover events that failed classification during ML downtime or to evaluate a new model version against historical logs, an offline reconciliation query must be used:

```sql
SELECT
  e.organization_id,
  e.project_id,
  e.event_id,
  e.message
FROM public.telemetry_events e
LEFT JOIN public.telemetry_classifications c
  ON e.project_id = c.project_id
 AND e.event_id = c.event_id
 AND c.model_name = :targetModelName
 AND c.model_version = :targetModelVersion
WHERE c.id IS NULL
  AND e.message IS NOT NULL
  AND btrim(e.message) <> ''
  AND e.message <> '(empty)'
  AND e.created_at >= :startTime
  AND e.created_at <= :endTime
ORDER BY e.created_at ASC
LIMIT :batchLimit;
```

### Key Query Properties
1. **Model Version Isolation**: Filtering by `:targetModelName` and `:targetModelVersion` in the `JOIN` condition ensures events classified under `1.0.0` remain eligible for reclassification under `2.0.0`.
2. **Normalized Message Filtering**: Excludes empty strings, whitespace, and `'(empty)'` produced by the normalizer.
3. **Execution Idempotency**: When backfilled rows are inserted, `ON CONFLICT (project_id, event_id, model_name, model_version) DO NOTHING` prevents duplicate rows if the backfill script is re-run.

---

## 10. Security & Resource Boundaries

1. **Internal-Only Network Access**:
   - The Python ML service (`observability-ml`) operates strictly on the internal Docker network (`ports: []` in production). No public ingress is permitted.
2. **Internal Service Authentication**:
   - Inter-service communication between NestJS and Python enforces an internal shared header token: `X-Internal-Token: ${ML_SERVICE_SECRET}`.
3. **Input Validation in Python**:
   - The Pydantic request model in `api.py` enforces:
     ```python
     class PredictRequest(BaseModel):
         message: str = Field(..., min_length=1, max_length=4096)
     ```
   - Messages exceeding 4096 characters are rejected with `422 Unprocessable Entity`.
4. **Credential & Sensitive Log Protection**:
   - In accordance with `pino.config.ts`, authorization headers, API keys, and sensitive tokens are strictly redacted from logs.
   - Raw log messages sent to inference are not logged at `info` or `error` level to prevent leaking PII.
5. **Regex Safety Note**:
   - Scikit-learn's default token pattern `r"(?u)\b\w\w+\b"` runs in linear time. The 4096 character limit is enforced for memory predictability and compute bounds, not ReDoS mitigation.

---

## 11. Empirical Benchmark Plan

All unverified throughput and latency claims are replaced by a concrete benchmark plan:

1. **Single-Message Inference Latency**:
   - Issue 1,000 synthetic HTTP `POST /predict` requests across representative message lengths: 50, 200, 1,000, and 4,000 characters.
   - Measure $p50$, $p90$, $p95$, $p99$ latency and memory footprint in the Python process.
2. **Concurrent Client Stress Test**:
   - Simulate 5, 10, and 20 concurrent connections issuing single predictions against the FastAPI Starlette worker threadpool using `autocannon`.
   - Measure requests/sec, error rate, and connection timeout incidence.
3. **End-to-End Consumer Lag & Recovery**:
   - Ingest 5,000 logs into `telemetry.raw`.
   - Simulate a 60-second ML service outage (`docker pause observability-ml`).
   - Measure consumer lag accumulation on `telemetry-classifier` versus `telemetry-persistence`.
   - Resume container and measure the lag drain rate.

---

## 12. Explicit Scope Exclusions

The following tasks are explicitly **excluded** from this phase:
1. **No Model Retraining**: The existing `error_classifier.joblib` artifact (V1 baseline) and its training dataset are preserved untouched.
2. **No Synchronous Ingestion Alteration**: Ingestion API (`POST /api/v1/ingest/logs`) remains strictly decoupled from ML inference.
3. **No Direct Modification of `telemetry_events` Table**: The core log table schema remains immutable; classification results live in their own dedicated table.
4. **No Custom DLQ or Kafka Transactions**: Conforms to existing ADR-0001 delivery semantics.
5. **No `telemetry.classified` Kafka Topic in V1**: Avoids dual-write consistency hazards without concrete downstream consumers.
6. **No Batch Inference Endpoint in V1**: Single-message inference is maintained for V1.
7. **No Automated Backfill Execution**: Backfill SQL is specified but execution scripts are deferred.

---

## 13. Remaining Decisions Requiring Human Sign-Off

| # | Item | Review Finding & Tradeoff | Recommended Decision | Requires Sign-Off? |
| :- | :--- | :--- | :--- | :---: |
| 1 | **Single-Message Inference for V1** | In-memory microbatching adds buffer complexity and crash risks. Single-message `POST /predict` is simpler and matches sequential `eachMessage` consumption. | Approve single-message inference for V1; batching deferred until lag threshold is crossed. | **Yes** |
| 2 | **Database-Only Tracking of Classifications** | Database tracks only successful predictions. Skipped and failed events are tracked via transient logs/metrics. | Approve absence-based interpretation in DB without fake rows. | **Yes** |
| 3 | **Diagnostic-Only Orphan Policy** | Orphan classifications must not be automatically deleted; they require investigation if detected. | Retain orphan query strictly as a diagnostic tool. | **Yes** |
