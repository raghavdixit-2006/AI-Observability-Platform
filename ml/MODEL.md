# Machine Learning Model Specification: Log Classifier

## Objective

Build and validate a supervised baseline model that classifies an incoming log message into:

- `ERROR`
- `NON_ERROR`

The model serves as an automated semantic filter for the observability platform, detecting failure indications directly from raw log text without relying on manual rules or leaky fields like log levels.

---

## Model Architecture

The baseline uses traditional statistical NLP:

$$\text{Raw Log Message} \longrightarrow \text{TF-IDF Vectorization} \longrightarrow \text{Logistic Regression} \longrightarrow \text{Prediction \& Probabilities}$$

### 1. Input Feature ($X$)
A single string representing the log message:
```text
"Unable to acquire a connection from the PostgreSQL pool"
```

### 2. Feature Extraction: TF-IDF
* **Vectorizer**: `sklearn.feature_extraction.text.TfidfVectorizer`
* **Configuration**:
  * `lowercase`: `True`
  * `stop_words`: `"english"`
  * `ngram_range`: `(1, 2)` (unigrams and bigrams)
  * `min_df`: `2` (tokens must appear in at least 2 training documents)
* **Training Vocabulary Size**: **75 features**

### 3. Classification Algorithm: Logistic Regression
* **Classifier**: `sklearn.linear_model.LogisticRegression`
* **Configuration**:
  * `max_iter`: `1000`
  * `class_weight`: `None` (standard baseline)
* **Intercept**:
  * Raw (for `NON_ERROR`): `-0.7947`
  * Aligned (for `ERROR`): `+0.7947`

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

* **Dataset Size**: 105 total records
* **Partition Strategy**: Stratified 80% Train / 20% Test (`random_state=42`)
* **Training Set**: 84 samples (58 `ERROR`, 26 `NON_ERROR`)
* **Testing Set**: 21 samples (15 `ERROR`, 6 `NON_ERROR`)
* **Leakage Prevention**: TF-IDF is fit strictly on the training set (`fit_transform`) and applied out-of-sample to the test set (`transform`).

---

## Empirical Baseline Results

Evaluated on the held-out development test set (21 samples):

| Metric | Score |
|---|---|
| **Overall Accuracy** | **76.19%** (`0.7619`) |
| **ERROR Precision** | **75.00%** (`0.7500`) |
| **ERROR Recall** | **100.00%** (`1.0000`) |
| **ERROR F1-Score** | **85.71%** (`0.8571`) |
| **NON_ERROR Precision** | **100.00%** (`1.0000`) |
| **NON_ERROR Recall** | **16.67%** (`0.1667`) |
| **NON_ERROR F1-Score** | **28.57%** (`0.2857`) |

### Detailed Classification Report
```text
              precision    recall  f1-score   support

       ERROR     0.7500    1.0000    0.8571        15
   NON_ERROR     1.0000    0.1667    0.2857         6

    accuracy                         0.7619        21
   macro avg     0.8750    0.5833    0.5714        21
weighted avg     0.8214    0.7619    0.6939        21
```

### Confusion Matrix

| | Predicted NON_ERROR | Predicted ERROR | Total Actual |
|---|---|---|---|
| **Actual NON_ERROR** | **1** (TN) | **5** (FP) | 6 |
| **Actual ERROR** | **0** (FN) | **15** (TP) | 15 |
| **Total Predicted** | 1 | 20 | 21 |

---

## Model Serialization & Artifacts

The complete preprocessing and model pipeline is serialized as a single scikit-learn `Pipeline` object using `joblib`:

```text
ml/log-classifier/models/
└── error_classifier.joblib (Size: ~3.94 KB)
```

Inference loads this single artifact, ensuring the identical vocabulary and token transformation without separate vectorizer management.

---

## Key Observations & Critical Limitations

1. **High ERROR Recall, Low NON_ERROR Recall**:
   - The model caught 100% of the true `ERROR` instances (0 false negatives).
   - However, 5 out of 6 `NON_ERROR` test cases were classified as `ERROR` (false positives).
   - **Root Cause**: The training set has 69% `ERROR` instances, giving the model an initial positive prior (`intercept = +0.7947` for ERROR). Furthermore, common infrastructure nouns (`database`, `connection`, `pool`, `redis`) appear frequently in failure logs in the training set and carry positive error coefficients.
2. **Compact Dataset Sensitivity**:
   - With 84 training examples and 75 features, each vocabulary token carries substantial individual weight.
3. **Generalization Scope**:
   - Test performance validates in-distribution pattern recognition on the curated vocabulary.
   - It does not imply zero-shot production readiness for arbitrary, unseen phrasing or unencountered third-party libraries.