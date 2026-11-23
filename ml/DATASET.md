# Supervised Log Classification Dataset

## Objective

The objective of this dataset is to train and evaluate a supervised machine learning baseline that classifies an arbitrary log message into one of two binary categories:

- `ERROR`
- `NON_ERROR`

---

## Dataset Provenance & Nature

- **Origin**: Curated supervised benchmark dataset designed specifically for microservice log classification and semantic error boundary testing.
- **Nature**: Curated domain examples rather than directly scraped raw production telemetry.
- **Design Focus**: Concise failure strings (e.g., `deadlock`, `connection refused`), realistic microservice failure statements, and challenging adversarial non-error statements that contain error-associated keywords (e.g., `Error rate returned to baseline`, `Failure count remains at zero`, `Rate limits were not exceeded during the sale`).
- **Balance**: Exactly balanced at the row level and at the unique-message level (618 `ERROR` / 618 `NON_ERROR`).

---

## Dataset Schema

The primary dataset is stored at:
`dataset/ml/processed/error_classification.csv`

It strictly contains the following two logical columns:

| Column | Type | Description |
|---|---|---|
| `message` | string | Log message text used as the sole model input feature ($X$) |
| `label` | categorical | Target class: `ERROR` or `NON_ERROR` ($y$) |

---

## Label Definitions

### ERROR
Logs indicating an actual runtime failure, exception, crash, timeout, unavailable dependency, or rejected transaction.

*Examples:*
- `Database host refused the connection`
- `Unable to acquire a connection from the PostgreSQL pool`
- `Payment provider did not respond before the request deadline`
- `connection pool exhaustion`
- `Worker process terminated prematurely`

### NON_ERROR
Logs indicating normal operations, successful transactions, state transitions, or status monitoring where no operational fault is occurring. This includes negative assertions where error keywords appear in benign contexts.

*Examples:*
- `User authentication completed successfully`
- `Redis connection established`
- `Order transaction committed successfully`
- `No errors detected during the health verification`
- `Failure count remains at zero`
- `Error rate returned to baseline`

---

## Dataset Statistics

### Primary Dataset (`dataset/ml/processed/error_classification.csv`)

* **Total Records**: 1,236
* **Total Columns**: 2 (`message`, `label`)
* **Missing Values**: 0 (0% missing in both `message` and `label`)
* **Exact Duplicate Rows**: 0
* **Unique Message Texts**: 1,236 (one row per unique message)
* **Conflicting Duplicate Messages**: 0 (no message is assigned multiple labels)
* **Class Distribution**:
  * `ERROR`: 618 records (50.00%)
  * `NON_ERROR`: 618 records (50.00%)
* **Character Length**:
  * Minimum: 8 characters (`deadlock`)
  * Maximum: 74 characters
  * Mean: 37.26 characters
  * Median: 37.00 characters

### Cleaning & Curation Actions

Relative to the earlier 1,476-row revision of this file:

| Action | Count |
|---|---|
| Exact duplicate rows removed (identical message text) | 549 |
| Non-statement fragments removed (`MySQL/database connectivity`, `HTTP 5xx situations`) | 2 |
| Labels corrected from `ERROR` to `NON_ERROR` (benign/expected events: cache miss, idle timeout, user-cancelled query, admin-killed query, user-aborted OAuth flow, deprecation warning) | 6 |
| New unique curated examples added | 311 (181 `ERROR`, 130 `NON_ERROR`) |
| Final rows / unique messages | 1,236 / 1,236 |

Duplicate rows were removed because they over-weight a small set of messages and can place identical text on both sides of a train/test split. The added examples cover failure and recovery modes that were previously missing: Kafka/streaming, RabbitMQ, gRPC, DNS, TLS/certificates, disk and inode exhaustion, Kubernetes lifecycle, serialization/schema faults, replication and locking, Elasticsearch, third-party email/SMS/push/carrier integrations, scheduling locks, resource exhaustion, and structured log lines with severity prefixes (`ERROR:`, `FATAL:`, `INFO:`, `DEBUG:`).

### Stratified Partitions (80% Train / 20% Test, `random_state=42`)

* **Training Split (`train.csv`)**: 988 records (80.0%)
  * `ERROR`: 494 records (50.0%)
  * `NON_ERROR`: 494 records (50.0%)
* **Testing Split (`test.csv`)**: 248 records (20.0%)
  * `ERROR`: 124 records (50.0%)
  * `NON_ERROR`: 124 records (50.0%)

---

## Data Pipeline Flow

```text
dataset/ml/processed/error_classification.csv (1,236 rows, 1:1 classes)
  │
  ├──> Validation & Cleaning (ce1_analysis.py)
  │     ├── Whitespace normalization
  │     ├── Validation: label in {'ERROR', 'NON_ERROR'}
  │     └── Duplicate / conflict check
  │
  ├──> Clean Dataset: ml/log-classifier/data/processed/error_classification_clean.csv (1,236 rows)
  │     ├── Stratified Train Set: train.csv (988 rows)
  │     └── Stratified Test Set : test.csv  (248 rows)
  │
  └──> Model Training (train.py) -> models/error_classifier.joblib
```

> **Evaluation note**: the 80/20 split above is a random split. Because many messages share lexical templates, a random split can place near-duplicate sentences on both sides and overstate generalisation. `train.py` therefore also reports a group-aware cross-validation score (messages grouped by lexical template) as the honest estimate. See `MODEL.md`.
