import os
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import joblib

MODEL_PATH = Path(__file__).resolve().parent.parent / "models" / "error_classifier.joblib"
pipeline = joblib.load(MODEL_PATH)

app = FastAPI(title="Log Classifier API")

cors_origins_env = os.getenv("CORS_ORIGIN", "*")
if cors_origins_env == "*":
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=".*",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    origins = [orig.strip() for orig in cors_origins_env.split(",") if orig.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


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

    uvicorn.run(app, host="0.0.0.0", port=8000)
