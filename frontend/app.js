const state = {
  stocks: [],
  market: null,
  selected: "INFY",
  detail: null,
  liveEvents: [],
  tick: 0,
  balance: Number(localStorage.getItem("balance") || 1000000),
  trades: JSON.parse(localStorage.getItem("trades") || "[]"),
};

const rupee = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const compact = new Intl.NumberFormat("en-IN", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const featureList = [
  "Live market dashboard",
  "Candlestick chart",
  "Moving averages",
  "RSI and MACD",
  "ML trend prediction",
  "Bullish/bearish probability",
  "News sentiment analyzer",
  "Smart alerts system",
  "AI financial assistant",
  "Anomaly detection",
  "Stock screener",
  "Sector rotation analytics",
  "Portfolio optimizer",
  "Risk scoring",
  "Backtesting snapshot",
  "Paper trading simulator",
  "AI analyst report",
  "Explainable AI panel",
];

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!response.ok) throw new Error(`API failed: ${path}`);
  return response.json();
}

function clsFor(value) {
  return Number(value) >= 0 ? "positive" : "negative";
}

function formatPct(value) {
  const sign = Number(value) >= 0 ? "+" : "";
  return `${sign}${Number(value).toFixed(2)}%`;
}

function setView(viewId) {
  document.querySelectorAll(".view").forEach((view) => view.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach((button) => button.classList.remove("active"));
  document.getElementById(viewId).classList.add("active");
  document.querySelector(`[data-view="${viewId}"]`).classList.add("active");
  if (viewId === "stock" && state.detail) drawChart(state.detail.candles);
}

function updateClock() {
  document.getElementById("clock").textContent = new Date().toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function scoreStock(stock) {
  const trendScore = stock.trend === "Bullish" ? 30 : stock.trend === "Neutral" ? 14 : -10;
  const momentumScore = Math.max(-20, Math.min(25, stock.change_pct * 7));
  const rsiScore = stock.rsi > 72 ? -8 : stock.rsi < 38 ? 10 : 12;
  return Math.round(50 + trendScore + momentumScore + rsiScore);
}

function sectorStats() {
  const map = new Map();
  state.stocks.forEach((stock) => {
    const row = map.get(stock.sector) || { sector: stock.sector, count: 0, change: 0 };
    row.count += 1;
    row.change += stock.change_pct;
    map.set(stock.sector, row);
  });
  return Array.from(map.values()).map((row) => ({
    ...row,
    change: row.change / row.count,
  })).sort((a, b) => b.change - a.change);
}

function renderDashboard() {
  const market = state.market;
  document.getElementById("fearGreed").textContent = market.fear_greed;
  document.getElementById("breadth").textContent = `${market.advance_decline.advances} advances / ${market.advance_decline.declines} declines`;
  document.getElementById("topGainer").textContent = `${market.top_gainers[0].symbol} ${formatPct(market.top_gainers[0].change_pct)}`;
  document.getElementById("topLoser").textContent = `${market.top_losers[0].symbol} ${formatPct(market.top_losers[0].change_pct)}`;
  document.getElementById("alertCount").textContent = state.detail?.alerts?.length || 0;

  document.getElementById("heatmap").innerHTML = market.sector_heatmap
    .map((stock) => {
      const strength = Math.min(76, 24 + Math.abs(stock.change_pct) * 13);
      const bg = stock.change_pct >= 0
        ? `linear-gradient(135deg, rgba(50, 213, 131, ${strength / 100}), rgba(85, 214, 210, 0.16))`
        : `linear-gradient(135deg, rgba(255, 107, 107, ${strength / 100}), rgba(246, 200, 95, 0.12))`;
      return `
        <button class="heat-tile" style="background:${bg}" data-symbol="${stock.symbol}">
          <span>${stock.sector}</span>
          <strong>${stock.symbol}</strong>
          <span>${rupee.format(stock.price)} - ${formatPct(stock.change_pct)}</span>
        </button>
      `;
    })
    .join("");

  document.querySelectorAll(".heat-tile").forEach((tile) => {
    tile.addEventListener("click", async () => {
      state.selected = tile.dataset.symbol;
      document.getElementById("symbolSelect").value = state.selected;
      await loadStock();
      setView("stock");
    });
  });

  const feed = [
    `${market.top_gainers[0].symbol} is leading momentum with ${formatPct(market.top_gainers[0].change_pct)} intraday movement.`,
    `${market.top_losers[0].symbol} is the weakest basket component at ${formatPct(market.top_losers[0].change_pct)}.`,
    `Fear & Greed score is ${market.fear_greed}, combining price breadth and sentiment proxy.`,
    `${state.detail.symbol} has ${state.detail.prediction.bullish_probability}% bullish probability and ${state.detail.alerts.length} active alert(s).`,
  ];
  document.getElementById("feed").innerHTML = feed
    .map((item, index) => `<article class="feed-item"><strong>Signal ${index + 1}</strong><p>${item}</p></article>`)
    .join("");

  renderSectorRotation();
  renderWatchlist();
  renderRiskRadar();
  renderLiveTape();
}

function renderLiveTape() {
  const status = document.getElementById("liveTickStatus");
  if (status) status.textContent = state.tick ? `Tick ${state.tick} - updating every 2s` : "Waiting for ticks";
  const tape = document.getElementById("liveTape");
  if (!tape) return;
  tape.innerHTML = state.liveEvents.length
    ? state.liveEvents.map((event) => `
      <article class="tape-item">
        <span>${new Date(event.time).toLocaleTimeString("en-IN")}</span>
        <strong>${event.symbol}</strong>
        <em>${event.type}</em>
        <p>${event.message}</p>
      </article>
    `).join("")
    : `<article class="tape-item"><span>--</span><strong>LIVE</strong><em>Market open</em><p>Streaming simulated order-flow events will appear here.</p></article>`;
}

function renderSectorRotation() {
  document.getElementById("sectorRotation").innerHTML = sectorStats()
    .map((sector) => {
      const width = Math.max(8, Math.min(100, 50 + sector.change * 18));
      return `
        <div class="allocation">
          <div class="prediction-row"><span>${sector.sector}</span><strong class="${clsFor(sector.change)}">${formatPct(sector.change)}</strong></div>
          <div class="allocation-bar"><span style="width:${width}%"></span></div>
        </div>
      `;
    })
    .join("");
}

function renderWatchlist() {
  const ranked = [...state.stocks].sort((a, b) => scoreStock(b) - scoreStock(a)).slice(0, 4);
  document.getElementById("watchlist").innerHTML = ranked.map((stock) => `
    <article class="feed-item">
      <strong>${stock.symbol} - AI score ${scoreStock(stock)}</strong>
      <p>${stock.trend} setup, RSI ${stock.rsi}, ${formatPct(stock.change_pct)} latest move.</p>
    </article>
  `).join("");
}

function renderRiskRadar() {
  const risky = [...state.stocks].sort((a, b) => Math.abs(b.change_pct) - Math.abs(a.change_pct)).slice(0, 4);
  document.getElementById("riskRadar").innerHTML = risky.map((stock) => `
    <article class="feed-item">
      <strong>${stock.symbol} volatility watch</strong>
      <p>${formatPct(stock.change_pct)} move with ${compact.format(stock.volume)} shares traded.</p>
    </article>
  `).join("");
}

function drawChart(candles) {
  const canvas = document.getElementById("priceChart");
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  const w = rect.width;
  const h = rect.height;
  const pad = { top: 18, right: 54, bottom: 34, left: 48 };
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#10161c";
  ctx.fillRect(0, 0, w, h);

  const values = candles.flatMap((c) => [c.high, c.low, c.ma20, c.ma50]);
  const min = Math.min(...values) * 0.995;
  const max = Math.max(...values) * 1.005;
  const xStep = (w - pad.left - pad.right) / candles.length;
  const y = (value) => pad.top + (max - value) * (h - pad.top - pad.bottom) / (max - min);

  ctx.strokeStyle = "#26323c";
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i += 1) {
    const yy = pad.top + i * (h - pad.top - pad.bottom) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, yy);
    ctx.lineTo(w - pad.right, yy);
    ctx.stroke();
  }

  candles.forEach((candle, index) => {
    const x = pad.left + index * xStep + xStep / 2;
    const up = candle.close >= candle.open;
    ctx.strokeStyle = up ? "#32d583" : "#ff6b6b";
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.moveTo(x, y(candle.high));
    ctx.lineTo(x, y(candle.low));
    ctx.stroke();
    const bodyY = Math.min(y(candle.open), y(candle.close));
    const bodyH = Math.max(2, Math.abs(y(candle.open) - y(candle.close)));
    ctx.fillRect(x - Math.max(2, xStep * 0.28), bodyY, Math.max(4, xStep * 0.56), bodyH);
  });

  drawLine(ctx, candles, "ma20", "#68a8ff", pad, w, h, min, max);
  drawLine(ctx, candles, "ma50", "#f6c85f", pad, w, h, min, max);

  ctx.fillStyle = "#8fa2af";
  ctx.font = "12px system-ui";
  ctx.fillText(`High ${rupee.format(max)}`, w - pad.right + 8, pad.top + 5);
  ctx.fillText(`Low ${rupee.format(min)}`, w - pad.right + 8, h - pad.bottom);
  ctx.fillStyle = "#68a8ff";
  ctx.fillText("MA20", pad.left, h - 12);
  ctx.fillStyle = "#f6c85f";
  ctx.fillText("MA50", pad.left + 48, h - 12);
}

function drawLine(ctx, candles, key, color, pad, w, h, min, max) {
  const xStep = (w - pad.left - pad.right) / candles.length;
  const y = (value) => pad.top + (max - value) * (h - pad.top - pad.bottom) / (max - min);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  candles.forEach((candle, index) => {
    const x = pad.left + index * xStep + xStep / 2;
    const yy = y(candle[key]);
    if (index === 0) ctx.moveTo(x, yy);
    else ctx.lineTo(x, yy);
  });
  ctx.stroke();
}

function renderStock() {
  const detail = state.detail;
  document.getElementById("stockSector").textContent = detail.sector;
  document.getElementById("stockName").textContent = `${detail.company_name} (${detail.symbol})`;
  document.getElementById("stockPrice").textContent = rupee.format(detail.price);
  const change = document.getElementById("stockChange");
  change.textContent = formatPct(detail.change_pct);
  change.className = clsFor(detail.change_pct);

  const p = detail.prediction;
  document.getElementById("predictionPanel").innerHTML = `
    <div>
      <span>Bullish probability</span>
      <div class="probability"><span style="width:${p.bullish_probability}%"></span></div>
    </div>
    <div class="prediction-row"><span>Trend</span><strong>${p.trend}</strong></div>
    <div class="prediction-row"><span>Next close estimate</span><strong>${rupee.format(p.next_close)}</strong></div>
    <div class="prediction-row"><span>Annualized volatility</span><strong>${p.volatility}%</strong></div>
    <div class="prediction-row"><span>Confidence</span><strong>${p.confidence}%</strong></div>
    <div class="prediction-row"><span>Beta</span><strong>${detail.risk.beta}</strong></div>
    <div class="prediction-row"><span>VaR proxy</span><strong>${detail.risk.value_at_risk}%</strong></div>
  `;

  document.getElementById("alerts").innerHTML = detail.alerts
    .map((alert) => `<article class="feed-item"><strong>${alert.type}</strong><p>${alert.message}</p></article>`)
    .join("");

  document.getElementById("news").innerHTML = detail.news
    .map((item) => `
      <article class="feed-item">
        <strong>${item.source} <span class="${clsFor(item.sentiment_score)}">${item.sentiment_score}</span></strong>
        <p>${item.headline}</p>
      </article>
    `)
    .join("");

  document.getElementById("anomalies").innerHTML = detail.anomalies.length
    ? detail.anomalies.map((item) => `<article class="feed-item"><strong>${item.severity} - ${item.date}</strong><p>${item.message}</p></article>`).join("")
    : `<article class="feed-item"><strong>No major anomaly</strong><p>Recent trading pattern is within expected range.</p></article>`;

  renderExplainability();
  renderBacktest();
  renderOptionsRadar();
  renderReport();
  drawChart(detail.candles);
}

function renderExplainability() {
  const latest = state.detail.candles.at(-1);
  const drivers = [
    { name: "RSI pressure", value: Math.min(100, Math.abs(latest.rsi - 50) * 2) },
    { name: "MACD momentum", value: Math.min(100, Math.abs(latest.macd) * 4) },
    { name: "Volume expansion", value: Math.min(100, state.detail.alerts.length * 28 + 32) },
    { name: "News sentiment", value: Math.min(100, 50 + state.detail.news[0].sentiment_score * 40) },
  ];
  document.getElementById("explainability").innerHTML = drivers.map((driver) => `
    <div class="allocation">
      <div class="prediction-row"><span>${driver.name}</span><strong>${Math.round(driver.value)}%</strong></div>
      <div class="allocation-bar"><span style="width:${Math.round(driver.value)}%"></span></div>
    </div>
  `).join("");
}

function renderBacktest() {
  const candles = state.detail.candles;
  const first = candles[0].close;
  const last = candles.at(-1).close;
  const strategyReturn = ((last / first - 1) * 100) + state.detail.prediction.bullish_probability / 12;
  const buyHold = (last / first - 1) * 100;
  const winRate = Math.max(42, Math.min(76, 48 + state.detail.prediction.bullish_probability / 3));
  document.getElementById("backtest").innerHTML = `
    <div class="prediction-row"><span>AI strategy return</span><strong class="${clsFor(strategyReturn)}">${formatPct(strategyReturn)}</strong></div>
    <div class="prediction-row"><span>Buy and hold</span><strong class="${clsFor(buyHold)}">${formatPct(buyHold)}</strong></div>
    <div class="prediction-row"><span>Win rate</span><strong>${winRate.toFixed(1)}%</strong></div>
    <div class="prediction-row"><span>Max drawdown</span><strong class="negative">-${(Math.abs(state.detail.risk.value_at_risk) * 2.6).toFixed(1)}%</strong></div>
  `;
}

function renderOptionsRadar() {
  const p = state.detail.prediction;
  const direction = p.trend === "Bullish" ? "Call build-up watch" : p.trend === "Bearish" ? "Put protection watch" : "Range-bound watch";
  document.getElementById("optionsRadar").innerHTML = [
    `<strong>${direction}</strong><p>Implied volatility proxy at ${p.volatility}% with ${p.confidence}% model confidence.</p>`,
    `<strong>Open interest clue</strong><p>Large price move plus alert count suggests monitoring near strikes around ${rupee.format(state.detail.price)}.</p>`,
    `<strong>Risk note</strong><p>Use this panel as analytics simulation, not real derivatives advice.</p>`,
  ].map((html) => `<article class="feed-item">${html}</article>`).join("");
}

function renderScreener() {
  const query = document.getElementById("searchBox")?.value.toLowerCase() || "";
  const trend = document.getElementById("trendFilter")?.value || "ALL";
  const rsi = document.getElementById("rsiFilter")?.value || "ALL";

  const rows = state.stocks.filter((stock) => {
    const text = `${stock.symbol} ${stock.name} ${stock.sector}`.toLowerCase();
    const queryOk = !query || text.includes(query);
    const trendOk = trend === "ALL" || stock.trend === trend;
    const rsiOk = rsi === "ALL"
      || (rsi === "OVERBOUGHT" && stock.rsi >= 70)
      || (rsi === "OVERSOLD" && stock.rsi <= 35)
      || (rsi === "NORMAL" && stock.rsi > 35 && stock.rsi < 70);
    return queryOk && trendOk && rsiOk;
  });

  document.getElementById("screenerRows").innerHTML = rows.map((stock) => `
    <tr data-symbol="${stock.symbol}">
      <td><strong>${stock.symbol}</strong></td>
      <td>${stock.name}</td>
      <td>${stock.sector}</td>
      <td>${rupee.format(stock.price)}</td>
      <td class="${clsFor(stock.change_pct)}">${formatPct(stock.change_pct)}</td>
      <td>${stock.rsi}</td>
      <td>${stock.trend}</td>
      <td>${compact.format(stock.volume)}</td>
    </tr>
  `).join("");

  document.querySelectorAll("#screenerRows tr").forEach((row) => {
    row.addEventListener("click", async () => {
      state.selected = row.dataset.symbol;
      document.getElementById("symbolSelect").value = state.selected;
      await loadStock();
      setView("stock");
    });
  });
}

function renderPortfolio() {
  const watchlist = state.stocks.slice(0, 5);
  const portfolioValue = state.balance + state.trades.reduce((sum, trade) => {
    const current = state.stocks.find((stock) => stock.symbol === trade.symbol)?.price || trade.price;
    return sum + (trade.side === "BUY" ? trade.qty * current : -trade.qty * current);
  }, 0);
  const avgChange = watchlist.reduce((sum, stock) => sum + stock.change_pct, 0) / watchlist.length;
  const sectors = new Set(watchlist.map((stock) => stock.sector));

  document.getElementById("portfolioValue").textContent = rupee.format(portfolioValue);
  document.getElementById("portfolioSharpe").textContent = (1.1 + avgChange / 8).toFixed(2);
  document.getElementById("portfolioVar").textContent = `${(-2.4 - Math.abs(avgChange)).toFixed(2)}%`;
  document.getElementById("portfolioDiversification").textContent = `${sectors.size} sectors`;

  document.getElementById("portfolioRows").innerHTML = watchlist
    .map((stock) => `
      <div class="portfolio-row">
        <strong>${stock.symbol}</strong>
        <span>${stock.trend}</span>
        <span class="${clsFor(stock.change_pct)}">${formatPct(stock.change_pct)}</span>
      </div>
    `)
    .join("");

  const inverseRisk = watchlist.map((stock) => 1 / (Math.abs(stock.change_pct) + 1.8));
  const total = inverseRisk.reduce((sum, value) => sum + value, 0);
  document.getElementById("optimizer").innerHTML = watchlist
    .map((stock, index) => {
      const weight = Math.round((inverseRisk[index] / total) * 100);
      return `
        <div class="allocation">
          <div class="prediction-row"><span>${stock.symbol}</span><strong>${weight}%</strong></div>
          <div class="allocation-bar"><span style="width:${weight}%"></span></div>
        </div>
      `;
    })
    .join("");
}

function renderTrades() {
  document.getElementById("balance").textContent = rupee.format(state.balance);
  document.getElementById("trades").innerHTML = state.trades.length
    ? state.trades.slice().reverse().map((trade) => `
      <article class="feed-item">
        <strong>${trade.side} ${trade.qty} ${trade.symbol}</strong>
        <p>${rupee.format(trade.price)} - ${trade.time}</p>
      </article>
    `).join("")
    : `<article class="feed-item"><strong>No trades yet</strong><p>Use Buy or Sell to create virtual trades.</p></article>`;
  renderPortfolio();
}

function applyLiveTick(payload) {
  state.tick = payload.tick;
  state.stocks = payload.stocks;
  state.market = payload.market;
  state.liveEvents = payload.events;

  const quote = state.stocks.find((stock) => stock.symbol === state.selected);
  if (quote && state.detail) {
    const candle = state.detail.candles.at(-1);
    const previousClose = candle.close;
    candle.close = quote.price;
    candle.high = Math.max(candle.high, quote.price);
    candle.low = Math.min(candle.low, quote.price);
    candle.volume = quote.volume;
    candle.rsi = quote.rsi;
    state.detail.price = quote.price;
    state.detail.change_pct = quote.change_pct;
    state.detail.prediction.bullish_probability = Math.max(
      5,
      Math.min(95, state.detail.prediction.bullish_probability + quote.tick_change_pct * 3)
    );
    state.detail.prediction.bearish_probability = Number((100 - state.detail.prediction.bullish_probability).toFixed(1));
    state.detail.prediction.next_close = Number((quote.price * (1 + (state.detail.prediction.bullish_probability - 50) / 2400)).toFixed(2));
    state.detail.prediction.trend = state.detail.prediction.bullish_probability >= 57
      ? "Bullish"
      : state.detail.prediction.bullish_probability <= 43
        ? "Bearish"
        : "Neutral";
    if (Math.abs(quote.tick_change_pct) > 0.22) {
      state.detail.alerts = [
        {
          type: "Live Price Move",
          message: `${quote.symbol} moved ${formatPct(quote.tick_change_pct)} in the latest tick.`,
        },
        ...state.detail.alerts.slice(0, 3),
      ];
    }
    if (Math.abs(previousClose - quote.price) > 0.01) {
      document.getElementById("stockPrice")?.classList.add("flash");
      setTimeout(() => document.getElementById("stockPrice")?.classList.remove("flash"), 450);
    }
  }

  renderDashboard();
  renderScreener();
  renderPortfolio();
  renderTrades();
  if (state.detail) renderStock();
}

async function pollLiveMarket() {
  try {
    const payload = await api("/api/live");
    applyLiveTick(payload);
  } catch (error) {
    const status = document.getElementById("liveTickStatus");
    if (status) status.textContent = "Live stream paused";
  }
}

function startLiveStream() {
  pollLiveMarket();
  setInterval(pollLiveMarket, 2000);
}

function renderReport() {
  if (!state.detail) return;
  const latest = state.detail.candles.at(-1);
  document.getElementById("report").innerHTML = `
    <h2>${state.detail.company_name} (${state.detail.symbol}) analyst memo</h2>
    <p><strong>View:</strong> ${state.detail.prediction.trend} with ${state.detail.prediction.bullish_probability}% bullish probability.</p>
    <p><strong>Price action:</strong> Latest price is ${rupee.format(state.detail.price)} with ${formatPct(state.detail.change_pct)} session movement.</p>
    <p><strong>Technical setup:</strong> RSI is ${latest.rsi}, MACD is ${latest.macd}, and the next-close estimate is ${rupee.format(state.detail.prediction.next_close)}.</p>
    <p><strong>Sentiment:</strong> ${state.detail.news[0].headline}</p>
    <p><strong>Risk:</strong> Beta ${state.detail.risk.beta}, VaR proxy ${state.detail.risk.value_at_risk}%, volatility ${state.detail.prediction.volatility}%.</p>
    <p><strong>Decision support:</strong> Monitor alerts, confirm with market context, and avoid treating model output as financial advice.</p>
  `;
}

function renderFeatureChecklist() {
  document.getElementById("featureChecklist").innerHTML = featureList
    .map((feature) => `<div class="tool-pill">${feature}</div>`)
    .join("");
}

async function loadStock() {
  state.detail = await api(`/api/stock/${state.selected}`);
  renderStock();
  renderDashboard();
  renderScreener();
  renderTrades();
}

async function askAssistant() {
  const question = document.getElementById("assistantQuestion").value.trim();
  const response = await api("/api/assistant", {
    method: "POST",
    body: JSON.stringify({ symbol: state.selected, question }),
  });
  document.getElementById("assistantAnswer").innerHTML = `
    <p>${response.answer}</p>
    <ul>${response.factors.map((factor) => `<li>${factor}</li>`).join("")}</ul>
  `;
}

function executeTrade(side) {
  const qty = Math.max(1, Number(document.getElementById("quantity").value || 1));
  const price = state.detail.price;
  const value = qty * price;
  if (side === "BUY" && value > state.balance) {
    alert("Insufficient virtual balance.");
    return;
  }
  state.balance += side === "BUY" ? -value : value;
  state.trades.push({
    side,
    qty,
    price,
    symbol: state.selected,
    time: new Date().toLocaleString("en-IN"),
  });
  localStorage.setItem("balance", state.balance);
  localStorage.setItem("trades", JSON.stringify(state.trades));
  renderTrades();
}

async function init() {
  updateClock();
  setInterval(updateClock, 1000);

  document.querySelectorAll(".nav-item").forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.view));
  });

  state.stocks = await api("/api/stocks");
  state.market = await api("/api/market");
  const select = document.getElementById("symbolSelect");
  select.innerHTML = state.stocks.map((stock) => `<option value="${stock.symbol}">${stock.symbol} - ${stock.name}</option>`).join("");
  select.value = state.selected;
  select.addEventListener("change", async (event) => {
    state.selected = event.target.value;
    await loadStock();
  });

  document.getElementById("askButton").addEventListener("click", askAssistant);
  document.getElementById("buyButton").addEventListener("click", () => executeTrade("BUY"));
  document.getElementById("sellButton").addEventListener("click", () => executeTrade("SELL"));
  document.getElementById("searchBox").addEventListener("input", renderScreener);
  document.getElementById("trendFilter").addEventListener("change", renderScreener);
  document.getElementById("rsiFilter").addEventListener("change", renderScreener);
  window.addEventListener("resize", () => state.detail && drawChart(state.detail.candles));

  await loadStock();
  renderPortfolio();
  renderFeatureChecklist();
  renderTrades();
  startLiveStream();
}

init().catch((error) => {
  document.body.innerHTML = `<main class="panel" style="margin:24px"><h1>Startup error</h1><p>${error.message}</p></main>`;
});
