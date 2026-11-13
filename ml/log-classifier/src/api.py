import os
from pathlib import Path
from fastapi import FastAPI, HTTPException, Header, Security
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import joblib

MODEL_PATH = Path(__file__).resolve().parent.parent / "models" / "error_classifier.joblib"
pipeline = joblib.load(MODEL_PATH)

MODEL_NAME = "log-classifier"
MODEL_VERSION = "1.0.0"
INTERNAL_SECRET = os.getenv("ML_SERVICE_SECRET", "").strip()

app = FastAPI(title="Log Classifier API")

cors_origins_env = os.getenv("CORS_ORIGIN", "*")
if cors_origins_env == "*":
    origins = ["*"]
else:
    origins = [o.strip() for o in cors_origins_env.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True if origins != ["*"] else False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PredictRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4096)


def verify_internal_auth(x_internal_token: str | None = Header(None, alias="X-Internal-Token")):
    if INTERNAL_SECRET and x_internal_token != INTERNAL_SECRET:
        raise HTTPException(status_code=401, detail="Unauthorized: invalid or missing internal token")


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model": "error_classifier.joblib",
        "modelName": MODEL_NAME,
        "modelVersion": MODEL_VERSION,
        "classes": pipeline.classes_.tolist(),
    }


@app.post("/predict")
def predict(
    req: PredictRequest,
    x_internal_token: str | None = Header(None, alias="X-Internal-Token"),
):
    verify_internal_auth(x_internal_token)
    msg = req.message.strip()
    if not msg:
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    if len(msg) > 4096:
        msg = msg[:4096]

    pred = pipeline.predict([msg])[0]
    idx = list(pipeline.classes_).index(pred)
    conf = float(pipeline.predict_proba([msg])[0][idx])
    return {
        "classification": str(pred),
        "isError": bool(pred == "ERROR"),
        "confidence": round(conf, 4),
        "modelName": MODEL_NAME,
        "modelVersion": MODEL_VERSION,
    }


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("api:app", host=host, port=port, reload=False)
