"""
Interactive CLI for Log Classification Inference
=================================================
Loads the trained error classifier pipeline and performs live prediction
on user-provided log messages.
"""

from pathlib import Path
import joblib


def load_pipeline():
    """Load the saved scikit-learn Pipeline from models/."""
    script_dir = Path(__file__).resolve().parent
    model_path = script_dir.parent / "models" / "error_classifier.joblib"

    if not model_path.exists():
        raise FileNotFoundError(
            f"Model artifact not found at: {model_path}.\n"
            "Please run 'train.py' first to train and save the model."
        )

    return joblib.load(model_path)


def predict_message(pipeline, message: str):
    """Predict class, isError flag, and confidence for a single log message."""
    prediction = pipeline.predict([message])[0]
    probabilities = pipeline.predict_proba([message])[0]

    # Find the confidence for the predicted class
    class_index = list(pipeline.classes_).index(prediction)
    confidence = probabilities[class_index] * 100

    is_error = prediction == "ERROR"

    return prediction, is_error, confidence


def main():
    print("=" * 60)
    print("LOG CLASSIFIER: INTERACTIVE INFERENCE CLI")
    print("=" * 60)

    pipeline = load_pipeline()
    print("Model pipeline loaded successfully from 'models/error_classifier.joblib'.")
    print("Ready for predictions.\n")

    while True:
        try:
            user_input = input("Enter log message (type 'exit' to quit): ")
        except (KeyboardInterrupt, EOFError):
            print("\nExiting CLI.")
            break

        cleaned_input = user_input.strip()

        # Handle exit/quit commands
        if cleaned_input.lower() in ("exit", "quit"):
            print("Exiting CLI. Goodbye!")
            break

        # Handle empty input
        if not cleaned_input:
            print("Message cannot be empty. Please enter a valid log message.\n")
            continue

        # Run inference
        classification, is_error, confidence = predict_message(pipeline, cleaned_input)

        import json
        result = {
            "classification": classification,
            "isError": is_error,
            "confidence": round(confidence / 100.0, 4)
        }

        print("\n--- Prediction Result ---")
        print(json.dumps(result, indent=2))
        print(f"Classification : {classification}")
        print(f"Is Error       : {is_error}")
        print(f"Confidence     : {confidence:.2f}%\n")


if __name__ == "__main__":
    main()
