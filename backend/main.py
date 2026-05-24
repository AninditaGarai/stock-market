from __future__ import annotations

import hashlib
import math
import random
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, List

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.preprocessing import StandardScaler


BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"

app = FastAPI(
    title="AI Stock Market Intelligence Terminal",
    description="One-day fintech MVP with market analytics, prediction, alerts, and AI-style explanations.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")


STOCKS: Dict[str, Dict[str, object]] = {
    "INFY": {"name": "Infosys", "sector": "IT Services", "base": 1480, "beta": 0.91},
    "TCS": {"name": "Tata Consultancy Services", "sector": "IT Services", "base": 3890, "beta": 0.82},
    "TATAMOTORS": {"name": "Tata Motors", "sector": "Automobiles", "base": 960, "beta": 1.32},
    "RELIANCE": {"name": "Reliance Industries", "sector": "Energy", "base": 2880, "beta": 1.05},
    "HDFCBANK": {"name": "HDFC Bank", "sector": "Banking", "base": 1540, "beta": 1.02},
    "ICICIBANK": {"name": "ICICI Bank", "sector": "Banking", "base": 1120, "beta": 1.12},
    "LT": {"name": "Larsen & Toubro", "sector": "Infrastructure", "base": 3480, "beta": 1.08},
    "SUNPHARMA": {"name": "Sun Pharma", "sector": "Pharma", "base": 1510, "beta": 0.74},
}

NEWS_TEMPLATES = [
    ("reported stronger operating margins and resilient demand", 0.76),
    ("faces pressure after cautious sector commentary", -0.48),
    ("saw institutional accumulation after heavy delivery volumes", 0.58),
    ("is being watched after a derivative open-interest build-up", -0.18),
    ("benefits from broader market risk-on sentiment", 0.42),
]

LIVE_QUOTES: Dict[str, Dict[str, object]] = {}
LIVE_EVENTS: List[Dict[str, object]] = []
LIVE_TICK = 0


class AssistantQuestion(BaseModel):
    symbol: str
    question: str


def _seed(symbol: str) -> int:
    return int(hashlib.sha256(symbol.encode()).hexdigest()[:8], 16)


def _sigmoid(value: float) -> float:
    return 1 / (1 + math.exp(-value))


def _make_market_frame(symbol: str, days: int = 130) -> pd.DataFrame:
    meta = STOCKS[symbol]
    rng = np.random.default_rng(_seed(symbol))
    dates = pd.date_range(end=datetime.now().date(), periods=days, freq="B")
    drift = rng.normal(0.0012, 0.00045)
    seasonal = np.sin(np.linspace(0, 8.5, days)) * 0.007
    shocks = rng.normal(0, 0.014 * float(meta["beta"]), days)
    returns = drift + seasonal + shocks

    close = float(meta["base"]) * np.cumprod(1 + returns)
    open_ = close * (1 + rng.normal(0, 0.006, days))
    high = np.maximum(open_, close) * (1 + np.abs(rng.normal(0.008, 0.004, days)))
    low = np.minimum(open_, close) * (1 - np.abs(rng.normal(0.008, 0.004, days)))
    volume = rng.integers(700_000, 6_000_000, days).astype(float)

    spike_ix = days - 4 - (_seed(symbol) % 8)
    volume[spike_ix] *= 2.7
    close[spike_ix] *= 1 + rng.choice([-1, 1]) * 0.035

    frame = pd.DataFrame(
        {
            "date": dates,
            "open": open_,
            "high": high,
            "low": low,
            "close": close,
            "volume": volume,
        }
    )
    return _add_indicators(frame)


def _add_indicators(df: pd.DataFrame) -> pd.DataFrame:
    delta = df["close"].diff()
    gain = delta.clip(lower=0).rolling(14).mean()
    loss = (-delta.clip(upper=0)).rolling(14).mean()
    rs = gain / loss.replace(0, np.nan)
    df["rsi"] = 100 - (100 / (1 + rs))
    df["ma20"] = df["close"].rolling(20).mean()
    df["ma50"] = df["close"].rolling(50).mean()
    ema12 = df["close"].ewm(span=12, adjust=False).mean()
    ema26 = df["close"].ewm(span=26, adjust=False).mean()
    df["macd"] = ema12 - ema26
    df["signal"] = df["macd"].ewm(span=9, adjust=False).mean()
    df["volatility"] = df["close"].pct_change().rolling(20).std() * math.sqrt(252)
    return df.bfill().ffill()


def _news(symbol: str) -> List[Dict[str, object]]:
    meta = STOCKS[symbol]
    start = _seed(symbol) % len(NEWS_TEMPLATES)
    items = []
    for idx in range(4):
        template, score = NEWS_TEMPLATES[(start + idx) % len(NEWS_TEMPLATES)]
        items.append(
            {
                "headline": f"{meta['name']} {template}",
                "source": ["MoneyControl", "Economic Times", "Reuters", "Reddit r/IndianStreetBets"][idx],
                "sentiment_score": round(score + ((idx - 1.5) * 0.05), 2),
                "timestamp": (datetime.now() - timedelta(hours=idx * 3 + 1)).isoformat(timespec="minutes"),
            }
        )
    return items


def _prediction(symbol: str, df: pd.DataFrame) -> Dict[str, object]:
    model_df = df.copy()
    model_df["return_1d"] = model_df["close"].pct_change()
    model_df["volume_change"] = model_df["volume"].pct_change()
    model_df["target"] = (model_df["close"].shift(-1) > model_df["close"]).astype(int)
    features = ["return_1d", "volume_change", "rsi", "macd", "volatility"]
    train = model_df.dropna().iloc[:-1]

    if len(train) < 30:
        bullish_probability = 0.5
    else:
        scaler = StandardScaler()
        x_train = scaler.fit_transform(train[features])
        y_train = train["target"]
        clf = RandomForestClassifier(n_estimators=120, max_depth=4, random_state=_seed(symbol))
        clf.fit(x_train, y_train)
        latest_x = scaler.transform(model_df.dropna().iloc[[-1]][features])
        bullish_probability = float(clf.predict_proba(latest_x)[0][1])

    latest = df.iloc[-1]
    recent_return = (df["close"].iloc[-1] / df["close"].iloc[-6] - 1) * 100
    sentiment = np.mean([item["sentiment_score"] for item in _news(symbol)])
    blended = bullish_probability * 0.72 + _sigmoid(sentiment) * 0.18 + _sigmoid(recent_return / 4) * 0.10
    next_close = latest["close"] * (1 + (blended - 0.5) / 24)

    return {
        "bullish_probability": round(blended * 100, 1),
        "bearish_probability": round((1 - blended) * 100, 1),
        "next_close": round(float(next_close), 2),
        "volatility": round(float(latest["volatility"] * 100), 2),
        "trend": "Bullish" if blended >= 0.57 else "Bearish" if blended <= 0.43 else "Neutral",
        "confidence": round(abs(blended - 0.5) * 165 + 54, 1),
    }


def _anomalies(symbol: str, df: pd.DataFrame) -> List[Dict[str, object]]:
    features = pd.DataFrame(
        {
            "return": df["close"].pct_change().fillna(0),
            "volume_z": (df["volume"] - df["volume"].rolling(20).mean()) / df["volume"].rolling(20).std(),
            "range": (df["high"] - df["low"]) / df["close"],
        }
    ).replace([np.inf, -np.inf], 0).fillna(0)
    model = IsolationForest(contamination=0.06, random_state=_seed(symbol))
    flags = model.fit_predict(features)
    recent = df.assign(anomaly=flags).tail(35)
    results = []
    for row in recent[recent["anomaly"] == -1].tail(4).to_dict("records"):
        results.append(
            {
                "date": row["date"].strftime("%Y-%m-%d"),
                "type": "Volume/price anomaly",
                "severity": "High" if row["volume"] > df["volume"].tail(20).mean() * 1.8 else "Medium",
                "message": f"Unusual move detected near Rs {row['close']:.2f} with {int(row['volume']):,} shares traded.",
            }
        )
    return results


def _alerts(symbol: str, df: pd.DataFrame) -> List[Dict[str, str]]:
    latest = df.iloc[-1]
    prev = df.iloc[-2]
    avg_volume = df["volume"].tail(20).mean()
    alerts = []
    if latest["volume"] > avg_volume * 1.6:
        alerts.append({"type": "Volume Spike", "message": f"{symbol} volume is {latest['volume'] / avg_volume:.1f}x above 20-day average."})
    if latest["rsi"] < 35:
        alerts.append({"type": "Oversold", "message": f"RSI is {latest['rsi']:.1f}; rebound watchlist candidate."})
    if latest["rsi"] > 70:
        alerts.append({"type": "Overbought", "message": f"RSI is {latest['rsi']:.1f}; momentum may cool."})
    if prev["macd"] < prev["signal"] and latest["macd"] > latest["signal"]:
        alerts.append({"type": "MACD Crossover", "message": "Bullish MACD crossover detected."})
    if not alerts:
        alerts.append({"type": "Watch", "message": f"{symbol} is trading normally; monitor sentiment and support levels."})
    return alerts


def _serialize_candles(df: pd.DataFrame) -> List[Dict[str, object]]:
    return [
        {
            "date": row["date"].strftime("%Y-%m-%d"),
            "open": round(float(row["open"]), 2),
            "high": round(float(row["high"]), 2),
            "low": round(float(row["low"]), 2),
            "close": round(float(row["close"]), 2),
            "volume": int(row["volume"]),
            "rsi": round(float(row["rsi"]), 2),
            "macd": round(float(row["macd"]), 2),
            "signal": round(float(row["signal"]), 2),
            "ma20": round(float(row["ma20"]), 2),
            "ma50": round(float(row["ma50"]), 2),
        }
        for row in df.tail(90).to_dict("records")
    ]


def _ensure_live_state() -> None:
    if LIVE_QUOTES:
        return
    for symbol, meta in STOCKS.items():
        df = _make_market_frame(symbol)
        latest = df.iloc[-1]
        prev = df.iloc[-2]
        LIVE_QUOTES[symbol] = {
            "symbol": symbol,
            "name": meta["name"],
            "sector": meta["sector"],
            "open": float(prev["close"]),
            "previous": float(prev["close"]),
            "price": float(latest["close"]),
            "high": float(latest["high"]),
            "low": float(latest["low"]),
            "volume": int(latest["volume"]),
            "rsi": float(latest["rsi"]),
            "trend": _prediction(symbol, df)["trend"],
            "last_delta": 0.0,
        }


def _live_rows() -> List[Dict[str, object]]:
    _ensure_live_state()
    rows = []
    for symbol, quote in LIVE_QUOTES.items():
        change_pct = (float(quote["price"]) / float(quote["open"]) - 1) * 100
        rows.append(
            {
                "symbol": symbol,
                "name": quote["name"],
                "sector": quote["sector"],
                "price": round(float(quote["price"]), 2),
                "change_pct": round(float(change_pct), 2),
                "tick_change_pct": round(float(quote["last_delta"]), 3),
                "volume": int(quote["volume"]),
                "rsi": round(float(quote["rsi"]), 1),
                "trend": quote["trend"],
            }
        )
    return rows


def _market_from_rows(rows: List[Dict[str, object]]) -> Dict[str, object]:
    gainers = sorted(rows, key=lambda item: item["change_pct"], reverse=True)[:3]
    losers = sorted(rows, key=lambda item: item["change_pct"])[:3]
    avg_sentiment = np.mean([np.mean([n["sentiment_score"] for n in _news(row["symbol"])]) for row in rows])
    avg_change = np.mean([row["change_pct"] for row in rows])
    fear_greed = round(float(50 + avg_sentiment * 38 + avg_change * 2), 1)
    return {
        "index_name": "NIFTY Intelligence Basket",
        "fear_greed": max(0, min(100, fear_greed)),
        "advance_decline": {
            "advances": len([row for row in rows if row["change_pct"] >= 0]),
            "declines": len([row for row in rows if row["change_pct"] < 0]),
        },
        "top_gainers": gainers,
        "top_losers": losers,
        "sector_heatmap": rows,
    }


def _advance_live_market() -> Dict[str, object]:
    global LIVE_TICK
    _ensure_live_state()
    LIVE_TICK += 1
    now = datetime.now().isoformat(timespec="seconds")

    for symbol, quote in LIVE_QUOTES.items():
        beta = float(STOCKS[symbol]["beta"])
        previous_price = float(quote["price"])
        shock = random.gauss(0, 0.0015 * beta)
        if random.random() < 0.08:
            shock += random.choice([-1, 1]) * random.uniform(0.0015, 0.0045) * beta

        price = max(1.0, previous_price * (1 + shock))
        quote["previous"] = previous_price
        quote["price"] = price
        quote["high"] = max(float(quote["high"]), price)
        quote["low"] = min(float(quote["low"]), price)
        quote["volume"] = int(quote["volume"]) + int(random.randint(8_000, 85_000) * beta)
        quote["last_delta"] = (price / previous_price - 1) * 100
        quote["rsi"] = max(12, min(92, float(quote["rsi"]) + shock * 900 + random.uniform(-0.35, 0.35)))

        if abs(float(quote["last_delta"])) > 0.22 or random.random() < 0.07:
            direction = "up-tick" if quote["last_delta"] >= 0 else "down-tick"
            event_type = "Momentum Spike" if abs(float(quote["last_delta"])) > 0.22 else "Order Flow"
            LIVE_EVENTS.insert(
                0,
                {
                    "time": now,
                    "symbol": symbol,
                    "type": event_type,
                    "message": f"{symbol} {direction}: {quote['last_delta']:+.2f}% tick, LTP Rs {price:.2f}, volume {int(quote['volume']):,}.",
                },
            )

    del LIVE_EVENTS[30:]
    rows = _live_rows()
    return {
        "tick": LIVE_TICK,
        "timestamp": now,
        "stocks": rows,
        "market": _market_from_rows(rows),
        "events": LIVE_EVENTS[:12],
    }


def _frame_with_live_quote(symbol: str) -> pd.DataFrame:
    _ensure_live_state()
    df = _make_market_frame(symbol)
    quote = LIVE_QUOTES[symbol]
    ix = df.index[-1]
    df.loc[ix, "close"] = float(quote["price"])
    df.loc[ix, "high"] = max(float(df.loc[ix, "high"]), float(quote["price"]))
    df.loc[ix, "low"] = min(float(df.loc[ix, "low"]), float(quote["price"]))
    df.loc[ix, "volume"] = int(quote["volume"])
    return _add_indicators(df)


@app.get("/")
def index() -> FileResponse:
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/api/stocks")
def stocks() -> List[Dict[str, object]]:
    return _live_rows()


@app.get("/api/market")
def market() -> Dict[str, object]:
    rows = stocks()
    return _market_from_rows(rows)


@app.get("/api/live")
def live_market() -> Dict[str, object]:
    return _advance_live_market()


@app.get("/api/stock/{symbol}")
def stock_detail(symbol: str) -> Dict[str, object]:
    symbol = symbol.upper()
    if symbol not in STOCKS:
        raise HTTPException(status_code=404, detail="Unknown stock symbol")
    df = _frame_with_live_quote(symbol)
    latest = df.iloc[-1]
    prev = df.iloc[-2]
    return {
        "symbol": symbol,
        "company_name": STOCKS[symbol]["name"],
        "sector": STOCKS[symbol]["sector"],
        "price": round(float(latest["close"]), 2),
        "change_pct": round(float((latest["close"] / prev["close"] - 1) * 100), 2),
        "candles": _serialize_candles(df),
        "prediction": _prediction(symbol, df),
        "news": _news(symbol),
        "alerts": _alerts(symbol, df),
        "anomalies": _anomalies(symbol, df),
        "risk": {
            "beta": STOCKS[symbol]["beta"],
            "value_at_risk": round(float(df["close"].pct_change().quantile(0.05) * 100), 2),
            "sharpe_proxy": round(float(df["close"].pct_change().mean() / df["close"].pct_change().std() * math.sqrt(252)), 2),
        },
    }


@app.post("/api/assistant")
def assistant(payload: AssistantQuestion) -> Dict[str, object]:
    symbol = payload.symbol.upper()
    if symbol not in STOCKS:
        raise HTTPException(status_code=404, detail="Unknown stock symbol")
    detail = stock_detail(symbol)
    prediction = detail["prediction"]
    latest_candle = detail["candles"][-1]
    news = detail["news"][:2]
    direction = "rose" if detail["change_pct"] >= 0 else "dropped"
    answer = (
        f"{detail['company_name']} {direction} {abs(detail['change_pct'])}% in the latest session. "
        f"The strongest signals are RSI at {latest_candle['rsi']}, MACD at {latest_candle['macd']}, "
        f"and model trend marked {prediction['trend']} with {prediction['bullish_probability']}% bullish probability. "
        f"Recent news sentiment is led by: {news[0]['headline']}. "
        f"For a one-day demo, treat this as decision support, not financial advice."
    )
    return {
        "question": payload.question,
        "answer": answer,
        "factors": [
            f"Technical setup: RSI {latest_candle['rsi']} and MACD {latest_candle['macd']}",
            f"Sentiment cue: {news[0]['headline']}",
            f"Risk cue: 5% daily VaR proxy {detail['risk']['value_at_risk']}%",
        ],
    }
