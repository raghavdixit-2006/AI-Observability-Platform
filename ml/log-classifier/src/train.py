"""
Log Classifier: Baseline Training Pipeline (Skeleton)
=====================================================
This script serves as the foundational template for training the binary
log classification baseline (ERROR vs NON_ERROR).

Dataset Inputs:
  - data/processed/train.csv (X_train = message, y_train = label)
  - data/processed/test.csv  (X_test = message, y_test = label)

Constraints:
  - Input Feature : message (raw log text)
  - Target Label  : label   (ERROR vs NON_ERROR)
  - Excluded      : level, service, isError, metadata, IDs, timestamps

The actual ML implementation steps are organized into clear TODO sections
to be implemented hands-on step-by-step.
"""

from pathlib import Path
import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    classification_report,
    confusion_matrix,
)


def get_data_paths():
    """Resolve paths to the processed train and test datasets."""
    # Current script location: ml/log-classifier/src/train.py
    script_dir = Path(__file__).resolve().parent
    ml_root = script_dir.parent  # ml/log-classifier

    train_path = ml_root / "data" / "processed" / "train.csv"
    test_path = ml_root / "data" / "processed" / "test.csv"
    models_dir = ml_root / "models"

    return train_path, test_path, models_dir


def main():
    print("=" * 70)
    print("LOG CLASSIFIER: BASELINE MODEL PIPELINE")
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

    # -------------------------------------------------------------------------
    # 2. SEPARATE FEATURES (X) AND TARGET (y)
    # -------------------------------------------------------------------------
    # X = message (raw log text input)
    # y = label   (target: ERROR vs NON_ERROR)
    X_train = df_train["message"]
    y_train = df_train["label"]

    X_test = df_test["message"]
    y_test = df_test["label"]

    print("\nFeature and Target Dimensions:")
    print(f"  X_train (text messages): {X_train.shape[0]:,} samples")
    print(f"  y_train (labels)       : {y_train.shape[0]:,} samples")
    print(f"  X_test  (text messages): {X_test.shape[0]:,} samples")
    print(f"  y_test  (labels)       : {y_test.shape[0]:,} samples")

    print("\nClass Distribution in Training Set:")
    print(y_train.value_counts())

    print("\nClass Distribution in Testing Set:")
    print(y_test.value_counts())

    # -------------------------------------------------------------------------
    # 1. TF-IDF VECTORIZATION
    # -------------------------------------------------------------------------
    print("\n" + "-" * 70)
    print("STEP 1: TF-IDF VECTORIZATION")
    print("-" * 70)

    vectorizer = TfidfVectorizer(
        lowercase=True,
        stop_words="english",
        ngram_range=(1, 2),
        min_df=2,
    )

    X_train_tfidf = vectorizer.fit_transform(X_train)
    X_test_tfidf = vectorizer.transform(X_test)

    print(f"Training TF-IDF matrix shape : {X_train_tfidf.shape}")
    print(f"Testing TF-IDF matrix shape  : {X_test_tfidf.shape}")
    print(f"Vocabulary size (features)   : {len(vectorizer.vocabulary_):,}")

    # -------------------------------------------------------------------------
    # 2. LOGISTIC REGRESSION MODEL
    # -------------------------------------------------------------------------
    print("\n" + "-" * 70)
    print("STEP 2: TRAINING LOGISTIC REGRESSION BASELINE")
    print("-" * 70)

    model = LogisticRegression(max_iter=1000)
    model.fit(X_train_tfidf, y_train)

    print("Logistic Regression model trained successfully!")

    # -------------------------------------------------------------------------
    # 3. PREDICTION
    # -------------------------------------------------------------------------
    print("\n" + "-" * 70)
    print("STEP 3: GENERATING PREDICTIONS")
    print("-" * 70)

    y_pred = model.predict(X_test_tfidf)
    y_proba = model.predict_proba(X_test_tfidf)

    print(f"Predictions generated for {len(y_pred):,} test samples.")

    # -------------------------------------------------------------------------
    # 4. MODEL EVALUATION
    # -------------------------------------------------------------------------
    print("\n" + "-" * 70)
    print("STEP 4: EVALUATION METRICS")
    print("-" * 70)

    acc = accuracy_score(y_test, y_pred)
    prec_error = precision_score(y_test, y_pred, pos_label="ERROR")
    rec_error = recall_score(y_test, y_pred, pos_label="ERROR")
    f1_error = f1_score(y_test, y_pred, pos_label="ERROR")

    print(f"Accuracy                 : {acc:.4f} ({acc * 100:.2f}%)")
    print(f"Precision (ERROR class)  : {prec_error:.4f}")
    print(f"Recall    (ERROR class)  : {rec_error:.4f}")
    print(f"F1-Score  (ERROR class)  : {f1_error:.4f}")

    actual_errors = (y_test == "ERROR").sum()
    predicted_errors = (y_pred == "ERROR").sum()
    print(f"\nNumber of actual ERROR samples    : {actual_errors}")
    print(f"Number of predicted ERROR samples : {predicted_errors}")

    print("\n--- Classification Report ---")
    print(classification_report(y_test, y_pred, digits=4))

    print("--- Confusion Matrix ---")
    labels = ["NON_ERROR", "ERROR"]
    cm = confusion_matrix(y_test, y_pred, labels=labels)
    cm_df = pd.DataFrame(
        cm,
        index=[f"Actual {lbl}" for lbl in labels],
        columns=[f"Pred {lbl}" for lbl in labels],
    )
    print(cm_df)

    # -------------------------------------------------------------------------
    # 5. MODEL SAVING
    # -------------------------------------------------------------------------
    print("\n" + "-" * 70)
    print("STEP 5: SAVING COMPLETE MODEL PIPELINE")
    print("-" * 70)

    # Ensure models directory exists
    models_dir.mkdir(parents=True, exist_ok=True)

    # Create complete Pipeline containing TfidfVectorizer and LogisticRegression
    pipeline = Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    lowercase=True,
                    stop_words="english",
                    ngram_range=(1, 2),
                    min_df=2,
                ),
            ),
            (
                "classifier",
                LogisticRegression(max_iter=1000),
            ),
        ]
    )

    # Fit complete pipeline on the training data
    pipeline.fit(X_train, y_train)

    # Save fitted pipeline artifact
    model_save_path = models_dir / "error_classifier.joblib"
    joblib.dump(pipeline, model_save_path)

    # Verify that file exists after saving and print clear success message
    if model_save_path.exists():
        file_size_kb = model_save_path.stat().st_size / 1024
        print("Model pipeline saved successfully!")
        print(f"  Saved Path : {model_save_path}")
        print(f"  File Size  : {file_size_kb:.2f} KB")

        # Reload the model and run a test prediction to verify serialization works
        print("\n--- Verifying Model Reload & Serialization ---")
        reloaded_pipeline = joblib.load(model_save_path)
        sample_test_msg = "Database connection failed"
        test_pred = reloaded_pipeline.predict([sample_test_msg])[0]
        test_prob = reloaded_pipeline.predict_proba([sample_test_msg])[0]
        max_prob = max(test_prob) * 100
        print(f"Reload test successful!")
        print(f"  Sample Input       : '{sample_test_msg}'")
        print(f"  Reloaded Prediction: {test_pred} (Confidence: {max_prob:.2f}%)")
    else:
        raise FileNotFoundError(f"Model file was not created at: {model_save_path}")

    print("\n" + "=" * 70)
    print("Baseline training, evaluation, and model saving complete.")
    print("=" * 70)


if __name__ == "__main__":
    main()