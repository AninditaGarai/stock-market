# Architecture

```text
Market Data Source
        |
        v
FastAPI Data Processor
        |
        v
Feature Engineering
  - returns
  - RSI
  - MACD
  - moving averages
  - volatility
        |
        v
ML Intelligence Layer
  - RandomForest direction probability
  - IsolationForest anomaly detection
  - sentiment scoring simulation
        |
        v
Insight Generator
        |
        v
Frontend Terminal
  - dashboard
  - stock detail
  - AI assistant
  - portfolio risk
  - paper trading
```

## Production Version

```text
NSE/BSE/Finnhub APIs
        |
Kafka or RabbitMQ
        |
FastAPI workers
        |
Redis + PostgreSQL
        |
ML services
        |
WebSocket gateway
        |
React/Next.js dashboard
```

## Database Tables To Add

```sql
CREATE TABLE stocks (
  id SERIAL PRIMARY KEY,
  symbol VARCHAR(20) UNIQUE NOT NULL,
  company_name TEXT NOT NULL,
  sector TEXT,
  market_cap NUMERIC
);

CREATE TABLE market_data (
  id SERIAL PRIMARY KEY,
  stock_id INT REFERENCES stocks(id),
  timestamp TIMESTAMPTZ NOT NULL,
  open NUMERIC,
  high NUMERIC,
  low NUMERIC,
  close NUMERIC,
  volume BIGINT,
  rsi NUMERIC,
  macd NUMERIC,
  moving_avg_50 NUMERIC,
  moving_avg_200 NUMERIC
);

CREATE TABLE alerts (
  id SERIAL PRIMARY KEY,
  user_id INT,
  stock_symbol VARCHAR(20),
  alert_type TEXT,
  message TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
```
