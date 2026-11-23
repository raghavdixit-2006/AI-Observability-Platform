# Machine Learning Model Specification: Log Classifier

## Objective

Build and validate a supervised model that classifies an incoming log message into:

- `ERROR`
- `NON_ERROR`

The model serves as an automated semantic filter for the observability platform, detecting failure indications directly from raw log text without relying on manual rules or leaky fields like log levels.

---

## Model Architecture

The model uses traditional statistical NLP:

$$\text{Raw Log Message} \longrightarrow \text{TF-IDF (word + char)} \longrightarrow \text{Logistic Regression} \longrightarrow \text{Prediction \& Probabilities}$$

### 1. Input Feature ($X$)

A single string representing the log message:

```text
"Unable to acquire a connection from the PostgreSQL pool"
```

Target: `label` (`ERROR` / `NON_ERROR`).

### 2. Feature Extraction: TF-IDF FeatureUnion

Two TF-IDF blocks are combined with a `FeatureUnion`:

| Block | Analyzer | N-gram range | `min_df` | Purpose |
|---|---|---|---|---|
| `word` | word | 1–2 | 1 | Vocabulary and short phrases (`not exceeded`, `connection refused`) |
| `char` | `char_wb` | 3–5 | 2 | Robustness to unseen phrasing, inflection and typos (`timeout` / `timed out`) |

Shared settings: `lowercase=True`, `sublinear_tf=True`.

**Stop words are NOT removed.** Scikit-learn's `english` stop-word list contains `no`, `not`, `cannot`, `never` and `none`. Removing them made benign statements such as `No errors detected` lexically identical to failure statements, which was the main cause of false positives in the previous baseline.

**Training vocabulary size**: 10,135 features (word + character blocks).

### 3. Classification Algorithm: Logistic Regression

* **Classifier**: `sklearn.linear_model.LogisticRegression`
* **Configuration**:
  * `C`: `8.0`
  * `class_weight`: `"balanced"` (keeps the boundary stable if the class ratio drifts)
  * `max_iter`: `3000`
  * `solver`: `lbfgs`
* **Intercept**:
  * Raw (for `NON_ERROR`): `+0.2165`
  * Aligned (for `ERROR`): `-0.2165`

### 4. Output

Structured prediction payload:

```json
{
  "classification": "ERROR",
  "isError": true,
  "confidence": 0.81
}
```

---

## Training & Evaluation Setup

* **Dataset Size**: 1,236 unique records (618 `ERROR`, 618 `NON_ERROR`)
* **Partition Strategy**: Stratified 80% Train / 20% Test (`random_state=42`)
* **Training Set**: 988 samples (494 `ERROR`, 494 `NON_ERROR`)
* **Testing Set**: 248 samples (124 `ERROR`, 124 `NON_ERROR`)
* **Leakage Prevention**: the dataset is de-duplicated before splitting, and TF-IDF is fit strictly on the training partition.
* **Hyperparameter Selection**: 5-fold stratified cross-validation and a group-aware protocol (below).

Three complementary evaluations are reported:

1. **Held-out random split** — the development metric used by `train.py`.
2. **Stratified 5-fold CV** on the training partition — variance estimate.
3. **Group-aware stratified 5-fold CV** — messages grouped by lexical template (`StratifiedGroupKFold`) so near-duplicate sentences cannot appear in both train and test and every fold keeps the class ratio. This is the honest generalisation estimate.

---

## Empirical Results

### 1. Held-out Test Set (248 samples, random split)

| Metric | Score |
|---|---|
| **Overall Accuracy** | **91.53%** (`0.9153`) |
| **ERROR Precision** | **88.72%** (`0.8872`) |
| **ERROR Recall** | **95.16%** (`0.9516`) |
| **ERROR F1-Score** | **91.83%** (`0.9183`) |
| **NON_ERROR Precision** | **94.78%** (`0.9478`) |
| **NON_ERROR Recall** | **87.90%** (`0.8790`) |
| **NON_ERROR F1-Score** | **91.21%** (`0.9121`) |
| **Macro F1** | **91.52%** (`0.9152`) |

```text
              precision    recall  f1-score   support

       ERROR     0.8872    0.9516    0.9183       124
   NON_ERROR     0.9478    0.8790    0.9121       124

    accuracy                         0.9153       248
   macro avg     0.9175    0.9153    0.9152       248
weighted avg     0.9175    0.9153    0.9152       248
```

| | Predicted NON_ERROR | Predicted ERROR | Total Actual |
|---|---|---|---|
| **Actual NON_ERROR** | **109** (TN) | **15** (FP) | 124 |
| **Actual ERROR** | **6** (FN) | **118** (TP) | 124 |

### 2. Stratified 5-fold CV (training partition, 988 samples)

* **Accuracy**: `87.95% +/- 2.87%`
* **Macro F1**: `87.92% +/- 2.90%`

### 3. Group-aware stratified 5-fold CV (all 1,236 samples, no template overlap)

| Metric | Score |
|---|---|
| **Overall Accuracy** | **89.32%** (`0.8932`) |
| **ERROR Precision / Recall / F1** | `87.97%` / `91.10%` / `89.51%` |
| **NON_ERROR Precision / Recall / F1** | `90.77%` / `87.54%` / `89.13%` |
| **Macro F1** | **89.32%** (`0.8932`) |

| | Predicted NON_ERROR | Predicted ERROR |
|---|---|---|
| **Actual NON_ERROR** | 541 | 77 |
| **Actual ERROR** | 55 | 563 |

This is the number that should be quoted for unseen phrasing. The random-split score is higher because many messages share templates and vocabulary.

---

## What Changed vs. the Previous Baseline

The previous baseline (105-sample dataset, `stop_words="english"`, `min_df=2`, word n-grams only) reported 76.19% test accuracy and 16.67% `NON_ERROR` recall. The current model was improved by:

| Change | Effect |
|---|---|
| Keep negations (`stop_words=None`) | Distinguishes `No errors detected` from `errors detected` |
| Add `char_wb` (3–5) features | Tolerates inflection and unseen wording |
| Remove 549 duplicate rows | No repeated examples inflating a single template |
| Fix 6 genuinely mislabeled rows | Removes contradictory training signal |
| Rebalance to exactly 618 / 618 | No positive prior favouring `ERROR` |
| Add 311 diverse examples | Covers previously unseen failure domains and severity-prefixed log lines |
| Tune `C=8`, `sublinear_tf=True`, `min_df=1` | Measured with group-aware CV |

Under the same group-aware protocol the previous configuration scored **82.7%**; the current model scores **89.3%**.

---

## Model Serialization & Artifacts

The complete preprocessing and model pipeline is serialized as a single scikit-learn `Pipeline` object using `joblib`:

```text
ml/log-classifier/models/
└── error_classifier.joblib (Size: ~289 KB)
```

Inference loads one artifact, guaranteeing identical vocabulary and token transformations without separate vectorizer management.

---

## Key Observations & Critical Limitations

1. **Residual false positives** are benign operational messages built from infrastructure vocabulary (`Upstream service returned a well-formed response`, `Authentication provider is online`, `Redis cluster state is OK`). With a bag-of-words model, infrastructure nouns carry a positive error weight unless a clear success or negation marker is present.
2. **Residual false negatives** are terse failure fragments (`worker crash`, `Order queue full`, `No healthy Redis nodes are available`). Short messages carry too few tokens for a linear model to separate them from benign status words.
3. **The token `error` is deliberately ambiguous** in this dataset: it appears in benign metric statements (`Error rate returned to baseline`, `Failure count remains at zero`) and in failure statements (`Fatal error: database connection refused`). The model must use surrounding context, not the token alone.
4. **Curated origin**: the corpus is a curated benchmark, not production telemetry. Scores measure in-distribution semantic pattern learning, not zero-shot readiness for arbitrary real-world logs.
5. **Linear model**: TF-IDF + Logistic Regression cannot represent word order beyond bigrams or long-range context. A transformer encoder would improve hard cases, at a large cost in model size and inference latency.
6. **Threshold**: predictions use the default 0.5 decision boundary. Tuning it on out-of-fold data gave a marginal gain that was not robust enough to justify a custom threshold contract.
