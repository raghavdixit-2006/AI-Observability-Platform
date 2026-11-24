"""
Inspect Model: Feature Weights and Coefficient Analysis
========================================================
Inspects the trained error_classifier.joblib pipeline to determine which
TF-IDF features are most strongly associated with ERROR and NON_ERROR classes.

The feature space is a FeatureUnion of word (1-2) and character (3-5) TF-IDF
blocks, therefore every feature name is prefixed with its block name:
  - 'word__<n-gram>' for word-level features
  - 'char__<n-gram>' for character-level features
"""

from pathlib import Path
import joblib
import numpy as np
from sklearn.pipeline import Pipeline, FeatureUnion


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
    if not isinstance(pipeline, Pipeline):
        raise TypeError("Expected loaded object to be a scikit-learn Pipeline.")

    # 3. Extract components
    vectorizer = pipeline.named_steps.get("tfidf")
    classifier = pipeline.named_steps.get("classifier")

    if vectorizer is None or classifier is None:
        raise ValueError("Pipeline must contain 'tfidf' and 'classifier' steps.")

    print(f"Pipeline Steps      : {list(pipeline.named_steps.keys())}")
    print(f"Feature Blocks      : {[name for name, _ in vectorizer.transformer_list]}")
    print(f"Classifier Classes  : {classifier.classes_.tolist()}")

    # 4. Obtain features and coefficients
    feature_names = vectorizer.get_feature_names_out()
    raw_coef = classifier.coef_[0]
    intercept = classifier.intercept_[0]
    vocab_size = len(feature_names)

    # In scikit-learn binary classification, classes_ = ['ERROR', 'NON_ERROR']
    # and coef_[0] corresponds to classes_[1] ('NON_ERROR').
    # Inverting the sign aligns weights with the ERROR class.
    error_coef = -raw_coef

    print(f"Model Intercept (raw for NON_ERROR): {intercept:.4f}")
    print(f"Model Intercept (aligned for ERROR): {-intercept:.4f}")
    print(f"Total Feature Count: {vocab_size:,}")
    print(
        "\nNote on Coefficient Alignment:\n"
        "Positive coefficient (+) -> stronger association with ERROR\n"
        "Negative coefficient (-) -> stronger association with NON_ERROR\n"
    )

    # 5. Sort features
    sorted_indices = np.argsort(error_coef)

    # 6. Top 20 ERROR-associated features
    print("Top ERROR-associated features:")
    for rank, idx in enumerate(sorted_indices[::-1][:20], start=1):
        print(f"{rank:2d}. {feature_names[idx]:<30} -> {error_coef[idx]:+.4f}")

    # 7. Top 20 NON_ERROR-associated features
    print("\nTop NON_ERROR-associated features:")
    for rank, idx in enumerate(sorted_indices[:20], start=1):
        print(f"{rank:2d}. {feature_names[idx]:<30} -> {error_coef[idx]:+.4f} "
              f"(NON_ERROR weight: {raw_coef[idx]:+.4f})")

    # 8. Specific keyword inspection (word block only)
    target_keywords = [
        "not",
        "no",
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

    name_to_index = {name: index for index, name in enumerate(feature_names)}

    print("\n" + "-" * 70)
    print("SPECIFIC KEYWORD COEFFICIENT INSPECTION (word block)")
    print("-" * 70)
    print(f"{'Feature':<16} | {'In Vocab':<10} | {'ERROR Coef (+ = ERROR)':<24} | {'Raw coef_[0]'}")
    print("-" * 70)

    for word in target_keywords:
        idx = name_to_index.get(f"word__{word}")
        if idx is not None:
            print(f"{word:<16} | {'Yes':<10} | {error_coef[idx]:>+12.4f}             | {raw_coef[idx]:>+10.4f}")
        else:
            print(f"{word:<16} | {'No':<10} | {'N/A (not in vocab)':<24} | {'N/A'}")

    print("=" * 70)


if __name__ == "__main__":
    main()
