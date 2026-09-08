"""
Inspect Model: Feature Weights and Coefficient Analysis
========================================================
Inspects the trained error_classifier.joblib pipeline to determine which
TF-IDF n-grams are most strongly associated with ERROR and NON_ERROR classes.
"""

from pathlib import Path
import joblib
import numpy as np
from sklearn.pipeline import Pipeline
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression


def main():
    print("=" * 70)
    print("INSPECT MODEL: TF-IDF & LOGISTIC REGRESSION WEIGHTS")
    print("=" * 70)

    # 1. Load pipeline
    script_dir = Path(__file__).resolve().parent
    model_path = script_dir.parent / "models" / "error_classifier.joblib"

    if not model_path.exists():
        raise FileNotFoundError(f"Model artifact not found at: {model_path}")

    pipeline = joblib.load(model_path)
    print(f"Loaded artifact from: {model_path}")

    # 2. Confirm pipeline type
    is_pipeline = isinstance(pipeline, Pipeline)
    print(f"Object is a scikit-learn Pipeline: {is_pipeline}")
    if not is_pipeline:
        raise TypeError("Expected loaded object to be a scikit-learn Pipeline.")

    # 3. Extract components
    vectorizer = pipeline.named_steps.get("tfidf")
    classifier = pipeline.named_steps.get("classifier")

    if vectorizer is None or classifier is None:
        raise ValueError("Pipeline must contain 'tfidf' and 'classifier' steps.")

    print(f"Pipeline Steps: {list(pipeline.named_steps.keys())}")
    print(f"Classifier Classes: {classifier.classes_.tolist()}")

    # 4. Obtain features and coefficients
    feature_names = vectorizer.get_feature_names_out()
    raw_coef = classifier.coef_[0]
    intercept = classifier.intercept_[0]
    vocab_size = len(feature_names)

    # Note on Scikit-Learn Binary Logistic Regression:
    # classes_ = ['ERROR', 'NON_ERROR']
    # In scikit-learn, coef_[0] corresponds to classes_[1] ('NON_ERROR').
    # To treat positive coefficient -> ERROR and negative coefficient -> NON_ERROR:
    # error_coef = -raw_coef
    error_coef = -raw_coef

    print(f"Model Intercept (raw for NON_ERROR): {intercept:.4f}")
    print(f"Model Intercept (aligned for ERROR): {-intercept:.4f}")
    print(f"Total Vocabulary Size: {vocab_size:,} features")
    print(
        "\nNote on Coefficient Alignment:\n"
        "In scikit-learn binary classification with classes ['ERROR', 'NON_ERROR'],\n"
        "raw coef_[0] weights the second class ('NON_ERROR'). Inverting signs gives\n"
        "ERROR-aligned coefficients where:\n"
        "  * Positive coefficient (+) -> stronger association with ERROR\n"
        "  * Negative coefficient (-) -> stronger association with NON_ERROR\n"
    )

    # 5. Sort features
    sorted_indices = np.argsort(error_coef)

    # 6. Top 20 ERROR-associated features (highest positive error_coef)
    top_error_indices = sorted_indices[::-1][:20]
    print("Top ERROR-associated features:")
    for rank, idx in enumerate(top_error_indices, start=1):
        print(f"{rank:2d}. {feature_names[idx]:<25} -> {error_coef[idx]:+.4f}")

    # 7. Top 20 NON_ERROR-associated features (lowest/most negative error_coef)
    top_non_error_indices = sorted_indices[:20]
    print("\nTop NON_ERROR-associated features:")
    for rank, idx in enumerate(top_non_error_indices, start=1):
        # We also show the NON_ERROR weight (+raw_coef) alongside
        print(f"{rank:2d}. {feature_names[idx]:<25} -> {error_coef[idx]:+.4f} (NON_ERROR weight: {raw_coef[idx]:+.4f})")

    # 8. Specific keywords inspection
    target_keywords = [
        "failed",
        "failure",
        "timeout",
        "error",
        "exception",
        "crash",
        "unavailable",
        "refused",
        "successfully",
        "success",
        "completed",
        "passed",
        "connected",
        "connection",
    ]

    print("\n" + "-" * 70)
    print("SPECIFIC KEYWORD COEFFICIENT INSPECTION")
    print("-" * 70)
    print(f"{'Feature':<16} | {'In Vocab':<10} | {'ERROR Coef (+ = ERROR)':<24} | {'Raw coef_[0]'}")
    print("-" * 70)

    for word in target_keywords:
        if word in vectorizer.vocabulary_:
            idx = vectorizer.vocabulary_[word]
            ecoef = error_coef[idx]
            rcoef = raw_coef[idx]
            print(f"{word:<16} | {'Yes':<10} | {ecoef:>+12.4f}             | {rcoef:>+10.4f}")
        else:
            print(f"{word:<16} | {'No':<10} | {'N/A (not in vocab)':<24} | {'N/A'}")

    print("=" * 70)


if __name__ == "__main__":
    main()
