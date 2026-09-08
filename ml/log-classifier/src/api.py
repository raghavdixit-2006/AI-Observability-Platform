from pathlib import Path
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
import joblib

MODEL_PATH = Path(__file__).resolve().parent.parent / "models" / "error_classifier.joblib"
pipeline = joblib.load(MODEL_PATH)

app = FastAPI(title="Log Classifier API")


class PredictRequest(BaseModel):
    message: str = Field(..., min_length=1)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model": "error_classifier.joblib",
        "classes": pipeline.classes_.tolist(),
    }


@app.post("/predict")
def predict(req: PredictRequest):
    msg = req.message.strip()
    if not msg:
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    pred = pipeline.predict([msg])[0]
    idx = list(pipeline.classes_).index(pred)
    conf = float(pipeline.predict_proba([msg])[0][idx])
    return {
        "classification": str(pred),
        "isError": bool(pred == "ERROR"),
        "confidence": round(conf, 4),
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
