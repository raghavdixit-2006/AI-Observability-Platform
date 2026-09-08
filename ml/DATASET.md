# Supervised Log Classification Dataset

## Objective

The objective of this dataset is to train and evaluate a supervised machine learning baseline that classifies an arbitrary log message into one of two binary categories:

- `ERROR`
- `NON_ERROR`

---

## Dataset Provenance & Nature

- **Origin**: Curated supervised benchmark dataset designed specifically for microservice log classification and semantic error boundary testing.
- **Nature**: Curated/synthetic domain examples rather than directly scraped raw production telemetry.
- **Design Focus**: Includes concise failure strings (e.g., `deadlock`, `connection refused`), realistic microservice failure statements, and challenging adversarial non-error statements containing error-associated keywords (e.g., `Error rate returned to baseline`, `Failure count remains at zero`, `Crash recovery completed successfully`).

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

### 1. Source Dataset (`dataset/ml/processed/error_classification.csv`)
* **Total Records**: 105
* **Total Columns**: 2 (`message`, `label`)
* **Missing Values**: 0 (0% missing in both `message` and `label`)
* **Exact Duplicate Rows**: 0
* **Unique Message Texts**: 105
* **Conflicting Duplicate Messages**: 0 (no message is assigned multiple labels)
* **Class Distribution**:
  * `ERROR`: 73 records (69.52%)
  * `NON_ERROR`: 32 records (30.48%)
* **Character Length**:
  * Minimum: 8 characters (`deadlock`)
  * Maximum: 63 characters (`Database connectivity was unavailable during request processing`)
  * Mean: 30.25 characters
  * Median: 27.00 characters

### 2. Cleaned Dataset (`ml/log-classifier/data/processed/error_classification_clean.csv`)
* **Total Records**: 105
* **Cleaning Actions**: Whitespace trimmed; 0 invalid labels; 0 blank messages removed; 0 duplicates removed.
* **Class Distribution**: Identical to source (73 `ERROR`, 32 `NON_ERROR`).

### 3. Stratified Partitions (80% Train / 20% Test, `random_state=42`)
* **Training Split (`train.csv`)**: 84 records (80.0%)
  * `ERROR`: 58 records (69.05%)
  * `NON_ERROR`: 26 records (30.95%)
* **Testing Split (`test.csv`)**: 21 records (20.0%)
  * `ERROR`: 15 records (71.43%)
  * `NON_ERROR`: 6 records (28.57%)

---

## Data Pipeline Flow

```text
dataset/ml/processed/error_classification.csv (105 rows)
  │
  ├──> Validation & Cleaning (ce1_analysis.py)
  │     ├── Whitespace normalization
  │     ├── Validation: label in {'ERROR', 'NON_ERROR'}
  │     └── Duplicate / conflict check
  │
  ├──> Clean Dataset: ml/log-classifier/data/processed/error_classification_clean.csv (105 rows)
  │     ├── Stratified Train Set: train.csv (84 rows)
  │     └── Stratified Test Set : test.csv  (21 rows)
  │
  └──> Model Training (train.py) -> models/error_classifier.joblib
```