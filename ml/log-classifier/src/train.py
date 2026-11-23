"""
Log Classifier: Training Pipeline
=================================
Trains the binary log classifier (ERROR vs NON_ERROR).

Dataset Inputs:
  - data/processed/train.csv (X_train = message, y_train = label)
  - data/processed/test.csv  (X_test = message, y_test = label)

Design Decisions:
  - Negations are preserved (no stop-word removal). Benign operational logs
    such as "no errors detected" or "failure count remains at zero" differ
    from failure logs mainly by a negation token, so removing stop words
    destroys the single most useful signal for the NON_ERROR class.
  - Word (1-2) and character (3-5) TF-IDF features are combined: word n-grams
    capture vocabulary, character n-grams keep the model robust to unseen
    phrasing, inflection and typos (e.g. "timeout"/"timed out").
  - class_weight="balanced" keeps the decision boundary stable if the class
    ratio of future dataset revisions drifts.

Evaluation:
  - Held-out development split (train.csv / test.csv).
  - Stratified 5-fold cross-validation on the training partition.
  - Group-aware 5-fold cross-validation: messages are grouped by lexical
    template (StratifiedGroupKFold) so near-duplicate sentences cannot appear
    in both train and test folds and every fold keeps the class ratio. This is
    the honest generalisation estimate; the plain random split benefits from
    shared vocabulary and overstates performance.
"""

from pathlib import Path
import joblib
import numpy as np
import pandas as pd
import re
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import (
    StratifiedGroupKFold,
    StratifiedKFold,
    cross_val_predict,
    cross_validate,
)
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    classification_report,
    confusion_matrix,
)

# Tuned on the curated dataset with group-aware 5-fold CV.
WORD_TFIDF_PARAMS = dict(
    lowercase=True,
    stop_words=None,
    ngram_range=(1, 2),
    min_df=1,
    sublinear_tf=True,
)
CHAR_TFIDF_PARAMS = dict(
    analyzer="char_wb",
    ngram_range=(3, 5),
    min_df=2,
    sublinear_tf=True,
)
CLASSIFIER_PARAMS = dict(
    C=8.0,
    max_iter=3000,
    class_weight="balanced",
    solver="lbfgs",
)


def build_pipeline() -> Pipeline:
    """Create the complete TF-IDF + Logistic Regression pipeline."""
    return Pipeline(
        [
            (
                "tfidf",
                FeatureUnion(
                    [
                        ("word", TfidfVectorizer(**WORD_TFIDF_PARAMS)),
                        ("char", TfidfVectorizer(**CHAR_TFIDF_PARAMS)),
                    ]
                ),
            ),
            ("classifier", LogisticRegression(**CLASSIFIER_PARAMS)),
        ]
    )


def get_data_paths():
    """Resolve paths to the processed train and test datasets."""
    script_dir = Path(__file__).resolve().parent
    ml_root = script_dir.parent  # ml/log-classifier

    train_path = ml_root / "data" / "processed" / "train.csv"
    test_path = ml_root / "data" / "processed" / "test.csv"
    models_dir = ml_root / "models"

    return train_path, test_path, models_dir


def template_signature(message: str) -> str:
    """Collapse a message to a template key used for leak-free group splitting."""
    normalized = re.sub(r"\d+", "#", message.lower())
    tokens = re.findall(r"[a-z]+", normalized)
    return " ".join(sorted(set(tokens)))


def report_metrics(y_true, y_pred, title: str) -> None:
    """Print accuracy, per-class metrics and the confusion matrix."""
    acc = accuracy_score(y_true, y_pred)
    prec_error = precision_score(y_true, y_pred, pos_label="ERROR", zero_division=0)
    rec_error = recall_score(y_true, y_pred, pos_label="ERROR", zero_division=0)
    f1_error = f1_score(y_true, y_pred, pos_label="ERROR", zero_division=0)
    prec_non = precision_score(y_true, y_pred, pos_label="NON_ERROR", zero_division=0)
    rec_non = recall_score(y_true, y_pred, pos_label="NON_ERROR", zero_division=0)
    f1_non = f1_score(y_true, y_pred, pos_label="NON_ERROR", zero_division=0)

    print(f"\n--- {title} ---")
    print(f"Accuracy                 : {acc:.4f} ({acc * 100:.2f}%)")
    print(f"Precision (ERROR)        : {prec_error:.4f}")
    print(f"Recall    (ERROR)        : {rec_error:.4f}")
    print(f"F1-Score  (ERROR)        : {f1_error:.4f}")
    print(f"Precision (NON_ERROR)    : {prec_non:.4f}")
    print(f"Recall    (NON_ERROR)    : {rec_non:.4f}")
    print(f"F1-Score  (NON_ERROR)    : {f1_non:.4f}")

    print("\n--- Classification Report ---")
    print(classification_report(y_true, y_pred, digits=4, zero_division=0))

    labels = ["NON_ERROR", "ERROR"]
    cm = confusion_matrix(y_true, y_pred, labels=labels)
    cm_df = pd.DataFrame(
        cm,
        index=[f"Actual {lbl}" for lbl in labels],
        columns=[f"Pred {lbl}" for lbl in labels],
    )
    print(cm_df)


def main():
    print("=" * 70)
    print("LOG CLASSIFIER: TRAINING PIPELINE")
    print("=" * 70)

    # -------------------------------------------------------------------------
    # 1. LOAD PROCESSED DATASETS
    # -------------------------------------------------------------------------
    train_path, test_path, models_dir = get_data_paths()

    print(f"Loading training data from : {train_path}")
    print(f"Loading testing data from  : {test_path}")

    if not train_path.exists() or not test_path.exists():
        raise FileNotFoundError(
            "Processed datasets not found! Run 'ce1_analysis.py' first to generate "
            "'data/processed/train.csv' and 'data/processed/test.csv'."
        )

    df_train = pd.read_csv(train_path)
    df_test = pd.read_csv(test_path)

    print(f"[OK] Loaded Train Set: {len(df_train):,} rows | Columns: {df_train.columns.tolist()}")
    print(f"[OK] Loaded Test Set : {len(df_test):,} rows | Columns: {df_test.columns.tolist()}")

    X_train, y_train = df_train["message"], df_train["label"]
    X_test, y_test = df_test["message"], df_test["label"]

    print("\nClass Distribution in Training Set:")
    print(y_train.value_counts())
    print("\nClass Distribution in Testing Set:")
    print(y_test.value_counts())

    # -------------------------------------------------------------------------
    # 2. CROSS-VALIDATED MODEL SELECTION ON THE TRAINING PARTITION
    # -------------------------------------------------------------------------
    print("\n" + "-" * 70)
    print("STEP 1: 5-FOLD STRATIFIED CROSS-VALIDATION (TRAINING PARTITION)")
    print("-" * 70)

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_results = cross_validate(
        build_pipeline(),
        X_train,
        y_train,
        cv=cv,
        scoring=("accuracy", "f1_macro"),
        n_jobs=1,
    )
    print(f"Accuracy  (mean +/- std): {cv_results['test_accuracy'].mean():.4f} "
          f"+/- {cv_results['test_accuracy'].std():.4f}")
    print(f"F1 macro  (mean +/- std): {cv_results['test_f1_macro'].mean():.4f} "
          f"+/- {cv_results['test_f1_macro'].std():.4f}")

    # -------------------------------------------------------------------------
    # 3. FIT ON TRAINING PARTITION AND EVALUATE ON HELD-OUT TEST SET
    # -------------------------------------------------------------------------
    print("\n" + "-" * 70)
    print("STEP 2: FIT ON TRAIN PARTITION / EVALUATE ON TEST PARTITION")
    print("-" * 70)

    pipeline = build_pipeline()
    pipeline.fit(X_train, y_train)
    print("Model trained successfully!")

    y_pred = pipeline.predict(X_test)
    report_metrics(y_test, y_pred, "HELD-OUT TEST SET (RANDOM SPLIT)")

    # -------------------------------------------------------------------------
    # 4. GROUP-AWARE CROSS-VALIDATION (HONEST GENERALISATION ESTIMATE)
    # -------------------------------------------------------------------------
    print("\n" + "-" * 70)
    print("STEP 3: GROUP-AWARE 5-FOLD CV (NO TEMPLATE OVERLAP BETWEEN FOLDS)")
    print("-" * 70)

    df_all = pd.concat(
        [df_train[["message", "label"]], df_test[["message", "label"]]],
        ignore_index=True,
    )
    groups = df_all["message"].map(template_signature).to_numpy()
    print(f"Unique lexical templates: {len(np.unique(groups)):,} "
          f"across {len(df_all):,} messages")

    group_pred = cross_val_predict(
        build_pipeline(),
        df_all["message"],
        df_all["label"],
        cv=StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=42),
        groups=groups,
        n_jobs=1,
    )
    report_metrics(df_all["label"], group_pred, "GROUP-AWARE 5-FOLD CV (ALL DATA)")

    # -------------------------------------------------------------------------
    # 5. MODEL SAVING
    # -------------------------------------------------------------------------
    print("\n" + "-" * 70)
    print("STEP 4: SAVING COMPLETE MODEL PIPELINE")
    print("-" * 70)

    models_dir.mkdir(parents=True, exist_ok=True)
    model_save_path = models_dir / "error_classifier.joblib"
    joblib.dump(pipeline, model_save_path)

    if not model_save_path.exists():
        raise FileNotFoundError(f"Model file was not created at: {model_save_path}")

    file_size_kb = model_save_path.stat().st_size / 1024
    print("Model pipeline saved successfully!")
    print(f"  Saved Path : {model_save_path}")
    print(f"  File Size  : {file_size_kb:.2f} KB")

    # Verify serialization round-trip
    print("\n--- Verifying Model Reload & Serialization ---")
    reloaded_pipeline = joblib.load(model_save_path)
    samples = [
        "Database connection failed",
        "No errors detected during the health verification",
        "Rate limits were not exceeded during the sale",
    ]
    for sample in samples:
        pred = reloaded_pipeline.predict([sample])[0]
        prob = reloaded_pipeline.predict_proba([sample])[0]
        conf = max(prob) * 100
        print(f"  {pred:<9s} ({conf:5.2f}%) <- '{sample}'")

    print("\n" + "=" * 70)
    print("Training, evaluation, and model saving complete.")
    print("=" * 70)


if __name__ == "__main__":
    main()
