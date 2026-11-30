from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

import pandas as pd
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from bundle.credit_model import CreditRiskModel

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR / "frontend"
ml_model = {}


@asynccontextmanager
async def lifespan(app: FastAPI):
    ml_model["model"] = CreditRiskModel(BASE_DIR / "bundle")
    yield
    ml_model.clear()


app = FastAPI(title="Credence Credit Risk API", version="1.0.0", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")


class LoanApplication(BaseModel):
    person_age: int = Field(ge=19, le=59)
    person_income: float = Field(gt=0)
    person_home_ownership: Literal["MORTGAGE", "OTHER", "OWN", "RENT"]
    person_emp_length: float = Field(ge=0, le=60)
    loan_intent: Literal["DEBTCONSOLIDATION", "EDUCATION", "HOMEIMPROVEMENT",
                         "MEDICAL", "PERSONAL", "VENTURE"]
    loan_grade: Literal["A", "B", "C", "D", "E", "F", "G"]
    loan_amnt: float = Field(gt=0)
    loan_int_rate: float = Field(gt=0, le=40)
    loan_percent_income: float = Field(ge=0, le=1)
    cb_person_default_on_file: Literal["Y", "N"]
    cb_person_cred_hist_length: int = Field(ge=0)


@app.get("/")
def home():
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/health")
def health():
    return {"status": "ok", "model_loaded": "model" in ml_model}


@app.post("/predict")
def predict(data: LoanApplication):
    model = ml_model["model"]
    input_df = pd.DataFrame([data.model_dump()])
    prob, label = model.predict(input_df)
    prob, label = float(prob[0]), int(label[0])
    return {
        "default_probability": round(prob, 4),
        "default_prediction": label,
        "threshold": model.threshold,
        "result": "high risk" if label == 1 else "low risk",
    }
