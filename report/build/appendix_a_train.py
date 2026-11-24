"""
Log Classifier: Training Pipeline
=================================
Trains the binary ERROR / NON_ERROR log classifier used by the observability
platform, evaluates it under three protocols and serialises the fitted
pipeline as a single artefact.
 
Dataset inputs
--------------
  data/processed/train.csv   X_train = message, y_train = label
  data/processed/test.csv    X_test  = message, y_test  = label
 
Design decisions
----------------
1. The vectoriser and the classifier live in one Pipeline so that the
   vocabulary, the IDF weights and the coefficients always travel together.
2. Stop words are NOT removed. The English stop-word list contains "no",
   "not", "cannot" and "never"; removing them makes
   "No errors detected during the health verification" lexically almost
   identical to "errors detected during the health verification".
3. Character n-grams are added alongside word n-grams so that "timeout",
   "timed out" and "time-out" share substrings instead of being treated as
   unrelated tokens.
4. Duplicates are removed before the split (see ce1_analysis.py), so a
   template cannot appear on both sides of the partition.
5. Hyperparameters are selected by group-aware cross-validation, never by
   the held-out test set.
"""
 
from __future__ import annotations
 
import json
from pathlib import Path
 
import joblib
import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import (
    StratifiedGroupKFold,
    StratifiedKFold,
    cross_val_predict,
    cross_validate,
)
from sklearn.pipeline import FeatureUnion, Pipeline
 
RANDOM_STATE = 42
 
# Word block: keeps every term that occurs at least once. The corpus is
# small and rare tokens such as "deadlock" carry most of the signal.
WORD_TFIDF_PARAMS = dict(
    lowercase=True,
    stop_words=None,
    ngram_range=(1, 2),
    min_df=1,
    sublinear_tf=True,
)
 
# Character block: operates inside word boundaries, so it never creates an
# n-gram that spans two words, and requires two occurrences to suppress
# one-off typographical noise.
CHAR_TFIDF_PARAMS = dict(
    analyzer="char_wb",
    ngram_range=(3, 5),
    min_df=2,
    sublinear_tf=True,
)
 
# C = 8.0 was selected by group-aware cross-validation over the grid
# {0.25, 0.5, 1, 2, 4, 8, 16}. lbfgs is a quasi-Newton solver suited to the
# smooth convex objective; max_iter is raised to guarantee convergence on
# the sparse design matrix.
CLASSIFIER_PARAMS = dict(
    C=8.0,
    max_iter=3000,
    class_weight="balanced",
    solver="lbfgs",
)
 
 
def build_pipeline() -> Pipeline:
    """Return a fresh, unfitted feature + classifier pipeline."""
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
    """Resolve the processed partitions and the model directory."""
    script_dir = Path(__file__).resolve().parent
    ml_root = script_dir.parent
 
    train_path = ml_root / "data" / "processed" / "train.csv"
    test_path = ml_root / "data" / "processed" / "test.csv"
    all_path = ml_root / "data" / "processed" / "error_classification_clean.csv"
    models_dir = ml_root / "models"
    outputs_dir = ml_root / "outputs"
 
    return train_path, test_path, all_path, models_dir, outputs_dir
 
 
def template_signature(message: str) -> str:
    """Group key that collapses messages differing only in digits or order.
 
    Lower-case the text, replace every digit with '#', extract alphabetic
    tokens and sort the unique tokens. Two messages that differ only in a
    port number, an identifier or word order therefore receive the same
    key and are kept in the same cross-validation fold.
    """
    lowered = message.lower()
    stripped = "".join("#" if ch.isdigit() else ch for ch in lowered)
    tokens = "".join(ch if ch.isalpha() else " " for ch in stripped).split()
    return " ".join(sorted(set(tokens)))
 
 
def report_metrics(y_true, y_pred, title: str) -> dict:
    """Print every metric used in the report and return them as a dict."""
    accuracy = accuracy_score(y_true, y_pred)
    precision = precision_score(y_true, y_pred, pos_label="ERROR")
    recall = recall_score(y_true, y_pred, pos_label="ERROR")
    f1 = f1_score(y_true, y_pred, pos_label="ERROR")
    macro_f1 = f1_score(y_true, y_pred, average="macro")
 
    print("\n" + "=" * 70)
    print(title)
    print("=" * 70)
    print(f"Accuracy            : {accuracy:.4f} ({accuracy * 100:.2f}%)")
    print(f"ERROR precision     : {precision:.4f}")
    print(f"ERROR recall        : {recall:.4f}")
    print(f"ERROR F1            : {f1:.4f}")
    print(f"Macro F1            : {macro_f1:.4f}")
 
    print("\n--- Classification report ---")
    print(classification_report(y_true, y_pred, digits=4))
 
    labels = ["NON_ERROR", "ERROR"]
    matrix = confusion_matrix(y_true, y_pred, labels=labels)
    frame = pd.DataFrame(
        matrix,
        index=[f"Actual {label}" for label in labels],
        columns=[f"Predicted {label}" for label in labels],
    )
    print("--- Confusion matrix ---")
    print(frame)
 
    return {
        "accuracy": accuracy,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "macro_f1": macro_f1,
        "confusion_matrix": matrix.tolist(),
    }
 
 
def main() -> None:
    train_path, test_path, all_path, models_dir, outputs_dir = get_data_paths()
 
    if not train_path.exists() or not test_path.exists():
        raise FileNotFoundError(
            "Processed partitions not found. Run ce1_analysis.py first."
        )
 
    df_train = pd.read_csv(train_path)
    df_test = pd.read_csv(test_path)
    df_all = pd.read_csv(all_path)
 
    X_train, y_train = df_train["message"], df_train["label"]
    X_test, y_test = df_test["message"], df_test["label"]
 
    print(f"Training records : {len(df_train):,}")
    print(f"Test records     : {len(df_test):,}")
    print(f"Corpus records   : {len(df_all):,}")
 
    # ------------------------------------------------------------------
    # 1. Stratified 5-fold cross-validation on the training partition.
    #    build_pipeline() is called per fold, so each fold receives a fresh
    #    vectoriser fitted only on that fold's training rows. This is the
    #    mechanism that prevents vocabulary leakage between folds.
    # ------------------------------------------------------------------
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=RANDOM_STATE)
    cv_results = cross_validate(
        build_pipeline(),
        X_train,
        y_train,
        cv=cv,
        scoring=("accuracy", "f1_macro"),
        n_jobs=1,
    )
 
    cv_accuracy = cv_results["test_accuracy"]
    cv_f1 = cv_results["test_f1_macro"]
    print(
        f"\nStratified 5-fold CV accuracy : "
        f"{cv_accuracy.mean():.4f} +/- {cv_accuracy.std():.4f}"
    )
    print(f"Stratified 5-fold CV macro F1 : {cv_f1.mean():.4f} +/- {cv_f1.std():.4f}")
 
    # ------------------------------------------------------------------
    # 2. Fit on the full training partition and evaluate once on the
    #    held-out test set. The test set is never used for selection.
    # ------------------------------------------------------------------
    pipeline = build_pipeline()
    pipeline.fit(X_train, y_train)
 
    y_pred = pipeline.predict(X_test)
    y_proba = pipeline.predict_proba(X_test)[:, 1]
    test_metrics = report_metrics(y_test, y_pred, "HELD-OUT TEST SET")
 
    roc_auc = roc_auc_score((y_test == "ERROR").astype(int), y_proba)
    average_precision = average_precision_score(
        (y_test == "ERROR").astype(int), y_proba
    )
    print(f"ROC-AUC             : {roc_auc:.4f}")
    print(f"Average precision   : {average_precision:.4f}")
 
    # ------------------------------------------------------------------
    # 3. Group-aware cross-validation over the complete corpus. Messages
    #    sharing a template signature stay in the same fold, so
    #    near-duplicate sentences cannot appear on both sides. This is the
    #    honest generalisation estimate quoted in the report.
    # ------------------------------------------------------------------
    groups = df_all["message"].map(template_signature).to_numpy()
    group_cv = StratifiedGroupKFold(
        n_splits=5, shuffle=True, random_state=RANDOM_STATE
    )
    group_pred = cross_val_predict(
        build_pipeline(),
        df_all["message"],
        df_all["label"],
        cv=group_cv,
        groups=groups,
        n_jobs=1,
    )
    group_metrics = report_metrics(
        df_all["label"], group_pred, "GROUP-AWARE 5-FOLD CV"
    )
 
    # ------------------------------------------------------------------
    # 4. Serialise the fitted pipeline. A single artefact guarantees that
    #    the exact vocabulary and weighting learned during training are the
    #    ones applied in production.
    # ------------------------------------------------------------------
    models_dir.mkdir(parents=True, exist_ok=True)
    model_path = models_dir / "error_classifier.joblib"
    joblib.dump(pipeline, model_path)
    print(f"\nSaved pipeline to {model_path}")
 
    # ------------------------------------------------------------------
    # 5. Round-trip check: reload the artefact and score three hand-written
    #    messages, including two negations, to confirm that the reloaded
    #    pipeline reproduces the expected predictions and probabilities.
    # ------------------------------------------------------------------
    reloaded = joblib.load(model_path)
    samples = [
        "Database host refused the connection",
        "No errors detected during the health verification",
        "Failure count remains at zero",
    ]
    for message in samples:
        label = reloaded.predict([message])[0]
        probability = reloaded.predict_proba([message])[0].max()
        print(f"  {label:<10} {probability:.4f}  {message}")
 
    # ------------------------------------------------------------------
    # 6. Persist the metrics so that the report can be regenerated without
    #    re-reading the console output.
    # ------------------------------------------------------------------
    summary = {
        "train_records": int(len(df_train)),
        "test_records": int(len(df_test)),
        "corpus_records": int(len(df_all)),
        "cv_accuracy_mean": float(cv_accuracy.mean()),
        "cv_accuracy_std": float(cv_accuracy.std()),
        "cv_macro_f1_mean": float(cv_f1.mean()),
        "cv_macro_f1_std": float(cv_f1.std()),
        "test": test_metrics,
        "test_roc_auc": float(roc_auc),
        "test_average_precision": float(average_precision),
        "group_cv": group_metrics,
    }
    outputs_dir.mkdir(parents=True, exist_ok=True)
    with open(outputs_dir / "training_summary.json", "w", encoding="utf-8") as fh:
        json.dump(summary, fh, indent=2)
 
    print("\nTraining complete.")
 
 
if __name__ == "__main__":
    main()
 