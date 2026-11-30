"""Load the credit-risk model from portable files (no pickled xgboost)."""
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from xgboost import Booster, DMatrix


class CreditRiskModel:
    def __init__(self, folder):
        folder = Path(folder)
        self.meta = json.loads((folder / "model_meta.json").read_text())
        self.columns = self.meta["columns"]
        self.threshold = self.meta["threshold"]
        n = len(self.meta["folds"])
        self.pre = [joblib.load(folder / f"pre_{i}.joblib") for i in range(n)]
        self.boosters = []
        for i in range(n):
            b = Booster()
            b.load_model(str(folder / f"xgb_{i}.json"))
            self.boosters.append(b)

    def predict_proba(self, df: pd.DataFrame) -> np.ndarray:
        df = df[self.columns]
        probs = []
        for pre, booster, cal in zip(self.pre, self.boosters, self.meta["folds"]):
            raw = booster.predict(DMatrix(pre.transform(df)))
            probs.append(1.0 / (1.0 + np.exp(cal["a"] * raw + cal["b"])))  # sigmoid calibration
        return np.mean(probs, axis=0)  # probability of default

    def predict(self, df: pd.DataFrame):
        p = self.predict_proba(df)
        return p, (p >= self.threshold).astype(int)
