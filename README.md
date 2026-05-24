# AI-Powered Stock Market Intelligence Terminal

A one-day placement-ready fintech MVP inspired by Bloomberg Terminal, TradingView, and Zerodha analytics. It combines a FastAPI backend, simulated market data, technical indicators, ML-style prediction, anomaly detection, AI-generated explanations, paper trading, and a polished dashboard.

## What It Demonstrates

- Full-stack product engineering
- FastAPI backend APIs
- Market-data style pipeline
- Technical indicators: RSI, MACD, moving averages, volatility
- ML prediction with scikit-learn
- Isolation Forest anomaly detection
- Sentiment-scored news feed
- AI financial assistant endpoint
- Portfolio risk and allocation view
- Paper trading simulator
- Live simulated trade tape and moving market prices

## Run Locally

```bash
pip install -r requirements.txt
uvicorn backend.main:app --reload
```

Open:

```text
http://127.0.0.1:8000
```

API docs:

```text
http://127.0.0.1:8000/docs
```

## Main APIs

```text
GET  /api/stocks
GET  /api/market
GET  /api/live
GET  /api/stock/{symbol}
POST /api/assistant
```

Example assistant body:

```json
{
  "symbol": "INFY",
  "question": "Why did Infosys move today?"
}
```

## One-Day Scope

This MVP uses deterministic base Indian stock data plus an in-memory live tick simulator so it can run reliably without API keys while still showing moving prices, volume changes, live tape events, alert updates, and portfolio mark-to-market behavior. The architecture is intentionally compatible with live providers such as Alpha Vantage, Finnhub, Polygon, Yahoo Finance, or broker APIs.

## Upgrade Path

1. Replace synthetic data with live NSE/BSE or Finnhub ingestion.
2. Store OHLCV candles in PostgreSQL.
3. Add Redis caching and WebSocket streaming.
4. Train LSTM/XGBoost models on historical candles.
5. Use FinBERT for real news sentiment.
6. Add SHAP explanations and backtesting reports.
7. Dockerize backend and deploy frontend/backend.

## Interview Line

"I built an AI-powered stock intelligence terminal with market analytics, technical indicators, ML-based prediction, anomaly detection, sentiment processing, paper trading, and an assistant API for explainable stock insights."
