const INITIAL_CASH = 1000000;
const STORAGE_KEY = "stockcast_demo_portfolio_v2";

// DOM Elements
const dashboardEl = document.querySelector(".dashboard");
let currentSymbol = (dashboardEl.dataset.symbol || "AAPL").trim().toUpperCase();

const headerSymbolEl = document.getElementById("headerSymbol");
const demoSymbolInput = document.getElementById("demoSymbolInput");
const switchSymbolBtn = document.getElementById("switchSymbolBtn");
const refreshFeedBtn = document.getElementById("refreshFeedBtn");
const liveTickToggle = document.getElementById("liveTickToggle");
const liveTickLed = document.getElementById("liveTickLed");
const liveTickLabel = document.getElementById("liveTickLabel");
const tickerChips = document.querySelectorAll(".ticker-chip");

const stockNameEl = document.getElementById("stockName");
const dayChangeBadgeEl = document.getElementById("dayChangeBadge");
const currentPriceValEl = document.getElementById("currentPriceVal");
const currentPriceEl = document.getElementById("currentPrice");
const totalEquityEl = document.getElementById("totalEquity");
const totalReturnBadgeEl = document.getElementById("totalReturnBadge");
const holdingsValueEl = document.getElementById("holdingsValue");
const balanceEl = document.getElementById("balance");
const holdingsCountEl = document.getElementById("holdingsCount");
const avgCostValEl = document.getElementById("avgCostVal");
const pnlEl = document.getElementById("pnl");
const unrealizedPnlEl = document.getElementById("unrealizedPnl");

const target7dValEl = document.getElementById("target7dVal");
const confidenceRiskValEl = document.getElementById("confidenceRiskVal");
const rsiValEl = document.getElementById("rsiVal");
const sma20ValEl = document.getElementById("sma20Val");

const signalBox = document.getElementById("signalBox");
const orderTypeButtons = document.querySelectorAll("[data-order-type]");
const limitPriceWrap = document.getElementById("limitPriceWrap");
const limitPriceInput = document.getElementById("limitPrice");
const quantityInput = document.getElementById("quantity");
const maxAffordableHint = document.getElementById("maxAffordableHint");
const summaryPriceEl = document.getElementById("summaryPrice");
const summaryTotalEl = document.getElementById("summaryTotal");
const summaryAfterBuyEl = document.getElementById("summaryAfterBuy");
const buyBtn = document.querySelector(".buy-btn");
const sellBtn = document.querySelector(".sell-btn");
const buyBtnLabel = document.getElementById("buyBtnLabel");
const sellBtnLabel = document.getElementById("sellBtnLabel");
const resetBtn = document.querySelector(".reset-btn");
const qtyChips = document.querySelectorAll(".qty-chip");
const allocChips = document.querySelectorAll(".alloc-chip");

const tabButtons = document.querySelectorAll(".tab-btn");
const tabPanels = document.querySelectorAll(".tab-panel");
const holdingsTableBody = document.querySelector("#holdingsTable tbody");
const ordersTableBody = document.querySelector("#ordersTable tbody");
const tradeTableBody = document.querySelector("#tradeTable tbody");
const positionsTabCount = document.getElementById("positionsTabCount");
const ordersTabCount = document.getElementById("ordersTabCount");
const tradeCountBadge = document.getElementById("tradeCountBadge");

const backBtn = document.getElementById("backBtn");
const themeBtn = document.getElementById("themeToggle");
const downloadPdfBtn = document.getElementById("downloadPdfBtn");
const tradeToast = document.getElementById("tradeToast");
const liveChartEl = document.getElementById("liveChart");
const openDemoChartBtn = document.getElementById("openDemoChartBtn");
const demoChartModal = document.getElementById("demoChartModal");
const closeDemoChartBtn = document.getElementById("closeDemoChartBtn");
const demoChartModalTitle = document.getElementById("demoChartModalTitle");
const liveChartFullEl = document.getElementById("liveChartFull");

// Runtime State
let state = loadAccountState();
let storageMode = "local";
let marketData = null;
let livePrice = 0;
let orderType = "MARKET";
let tickTimer = null;
let toastTimer = null;

function defaultState() {
  return {
    cash: INITIAL_CASH,
    realizedPnl: 0,
    positions: {},
    pendingOrders: [],
    trades: [],
    prices: {}
  };
}

function loadAccountState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return {
      cash: typeof parsed.cash === "number" ? parsed.cash : INITIAL_CASH,
      realizedPnl: typeof parsed.realizedPnl === "number" ? parsed.realizedPnl : 0,
      positions: parsed.positions || {},
      pendingOrders: Array.isArray(parsed.pendingOrders) ? parsed.pendingOrders : [],
      trades: Array.isArray(parsed.trades) ? parsed.trades : [],
      prices: parsed.prices || {}
    };
  } catch {
    return defaultState();
  }
}

function saveAccountState(latestTrade = null) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (storageMode === "supabase") {
    fetch("/api/demo/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state, latestTrade })
    }).catch((err) => console.warn("Supabase sync warning:", err));
  }
}

async function initDemoAccount() {
  try {
    const res = await fetch("/api/demo/state");
    if (!res.ok) return;
    const remote = await res.json();
    if (remote.storage === "supabase") {
      storageMode = "supabase";
      state = {
        cash: typeof remote.cash === "number" ? remote.cash : INITIAL_CASH,
        realizedPnl: typeof remote.realizedPnl === "number" ? remote.realizedPnl : 0,
        positions: remote.positions || {},
        pendingOrders: Array.isArray(remote.pendingOrders) ? remote.pendingOrders : [],
        trades: Array.isArray(remote.trades) ? remote.trades : [],
        prices: { ...(state.prices || {}), ...(remote.prices || {}) }
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      refreshPortfolioUI();
    }
  } catch (err) {
    console.warn("Using local demo storage:", err);
  }
}

function fmtMoney(val) {
  const num = Number(val) || 0;
  return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtSignedMoney(val) {
  const num = Number(val) || 0;
  const sign = num > 0 ? "+" : num < 0 ? "-" : "";
  return `${sign}${fmtMoney(Math.abs(num))}`;
}

function showToast(msg) {
  if (!tradeToast) return;
  tradeToast.textContent = msg;
  tradeToast.style.display = "block";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    tradeToast.style.display = "none";
  }, 3400);
}

// === Theme Toggle ===
function syncThemeLabel() {
  if (!themeBtn) return;
  const isLight = document.body.classList.contains("light");
  const label = themeBtn.querySelector(".theme-label");
  if (label) label.textContent = isLight ? "Dark Studio" : "Light Mode";
}

if (localStorage.getItem("theme") === "light") {
  document.body.classList.add("light");
}
syncThemeLabel();

if (themeBtn) {
  themeBtn.addEventListener("click", () => {
    document.body.classList.toggle("light");
    localStorage.setItem("theme", document.body.classList.contains("light") ? "light" : "dark");
    syncThemeLabel();
    if (marketData) {
      renderChart(marketData, liveChartEl, false);
      if (isModalOpen()) {
        renderChart(marketData, liveChartFullEl, true);
      }
    }
  });
}

// === Chart Rendering (Candlestick + SMA20 + 7D AI Forecast) ===
function isModalOpen() {
  return Boolean(demoChartModal && demoChartModal.style.display !== "none");
}

function renderChart(data, targetEl = liveChartEl, isExpanded = false) {
  const isLight = document.body.classList.contains("light");
  const isMobile = window.innerWidth < 640;

  const textColor = isLight ? "#1a1e24" : "#d9dee6";
  const gridColor = isLight ? "rgba(0, 0, 0, 0.07)" : "rgba(255, 255, 255, 0.06)";
  const upColor = isLight ? "#059669" : "#34d399";
  const downColor = isLight ? "#dc2626" : "#ff5a36";
  const forecastColor = isLight ? "#f04e18" : "#ff7840";
  const smaColor = isLight ? "#2563eb" : "#60a5fa";
  const ciFill = isLight ? "rgba(240, 78, 24, 0.14)" : "rgba(255, 94, 36, 0.17)";
  const hoverBg = isLight ? "#ffffff" : "#181b20";

  const traceCandles = {
    x: data.hist_dates,
    open: data.hist_open,
    high: data.hist_high,
    low: data.hist_low,
    close: data.hist_close,
    type: "candlestick",
    name: `${data.symbol} OHLC`,
    increasing: { line: { color: upColor }, fillcolor: upColor },
    decreasing: { line: { color: downColor }, fillcolor: downColor },
    hoverlabel: { bgcolor: hoverBg, font: { color: textColor } }
  };

  const traces = [traceCandles];

  if (Array.isArray(data.sma_20) && data.sma_20.length === data.hist_dates.length) {
    traces.push({
      x: data.hist_dates,
      y: data.sma_20,
      mode: "lines",
      name: "SMA (20)",
      line: { color: smaColor, width: 1.6 }
    });
  }

  if (Array.isArray(data.future_dates) && Array.isArray(data.forecast)) {
    traces.push({
      x: data.future_dates,
      y: data.forecast,
      mode: "lines+markers",
      name: "7D AI Forecast",
      line: { color: forecastColor, dash: "dot", width: 2.4 },
      marker: { color: forecastColor, size: 5.5 }
    });
  }

  if (Array.isArray(data.upper) && Array.isArray(data.lower)) {
    traces.push({
      x: data.future_dates.concat(data.future_dates.slice().reverse()),
      y: data.upper.concat(data.lower.slice().reverse()),
      fill: "toself",
      fillcolor: ciFill,
      line: { color: "transparent" },
      hoverinfo: "skip",
      showlegend: true,
      name: "95% Band"
    });
  }

  const layout = {
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(0,0,0,0)",
    font: { color: textColor, family: "Inter, sans-serif", size: isMobile ? 11 : 12 },
    title: {
      text: `${data.symbol} — 180D Market, SMA(20) & 7D Forecast`,
      x: 0.01,
      xanchor: "left",
      y: 0.97,
      font: {
        family: "Space Grotesk, sans-serif",
        size: isMobile ? 12.5 : isExpanded ? 17 : 14.5,
        color: textColor
      }
    },
    xaxis: {
      gridcolor: gridColor,
      showspikes: true,
      spikethickness: 1,
      spikecolor: forecastColor,
      spikedash: "dot",
      rangeslider: { visible: isExpanded && !isMobile }
    },
    yaxis: {
      gridcolor: gridColor,
      tickprefix: "₹"
    },
    legend: {
      orientation: "h",
      y: isMobile ? -0.24 : -0.15,
      x: 0.5,
      xanchor: "center"
    },
    margin: isMobile
      ? { l: 48, r: 12, t: 54, b: 64 }
      : { l: 62, r: 22, t: 58, b: isExpanded ? 74 : 56 },
    hovermode: "x unified"
  };

  Plotly.newPlot(targetEl, traces, layout, {
    responsive: true,
    displayModeBar: isExpanded || !isMobile
  });
}

// === Fetch Aligned Market + SARIMAX Signal Data ===
async function loadSymbolData(rawSymbol) {
  const sym = (rawSymbol || currentSymbol).trim().toUpperCase();
  if (!sym) return;

  currentPriceEl.textContent = `Syncing ${sym} telemetry & SARIMAX signal…`;
  signalBox.className = "signal-box glass-screen";
  signalBox.innerHTML = `<div class="signal-main">AI Signal: Syncing…</div><div class="signal-sub">Aligning with SARIMAX 7-day forecast</div>`;

  try {
    const res = await fetch("/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbol: sym })
    });
    const data = await res.json();

    if (!res.ok) {
      currentPriceEl.textContent = data.error || "Failed to load ticker.";
      showToast(data.error || `Could not load ${sym}.`);
      return;
    }

    marketData = data;
    currentSymbol = data.symbol;
    livePrice = Number(data.last_close);
    state.prices[currentSymbol] = livePrice;
    saveAccountState();

    // Sync UI symbol indicators
    if (headerSymbolEl) headerSymbolEl.textContent = currentSymbol;
    if (demoSymbolInput) demoSymbolInput.value = currentSymbol;
    if (stockNameEl) stockNameEl.textContent = currentSymbol;
    if (buyBtnLabel) buyBtnLabel.textContent = `Buy ${currentSymbol}`;
    if (sellBtnLabel) sellBtnLabel.textContent = `Sell ${currentSymbol}`;
    if (limitPriceInput && !limitPriceInput.value) {
      limitPriceInput.value = livePrice.toFixed(2);
    }

    tickerChips.forEach((chip) => {
      const chipSym = chip.dataset.symbol;
      chip.classList.toggle("active", chipSym === currentSymbol || `${chipSym}.NS` === currentSymbol);
    });

    // Update Technical Indicators & Aligned AI Signal
    const target7d = data.forecast[data.forecast.length - 1];
    const pct7d = data.pct_change_7d ?? (((target7d - livePrice) / livePrice) * 100);
    const sign7d = pct7d >= 0 ? "+" : "";

    target7dValEl.textContent = `${fmtMoney(target7d)} (${sign7d}${Number(pct7d).toFixed(2)}%)`;
    confidenceRiskValEl.textContent = `${Number(data.accuracy).toFixed(1)}% / ${data.risk}`;
    rsiValEl.textContent = data.rsi_14 !== undefined ? `${data.rsi_14}` : "--";
    sma20ValEl.textContent = data.latest_sma20 !== undefined ? fmtMoney(data.latest_sma20) : "--";

    signalBox.className = `signal-box glass-screen ${data.color_class}`;
    signalBox.innerHTML = `
      <div class="signal-main">AI Signal: ${data.signal}</div>
      <div class="signal-sub">SARIMAX 7D projection: ${sign7d}${Number(pct7d).toFixed(2)}% • Confidence ${Number(data.accuracy).toFixed(1)}%</div>
    `;

    renderChart(data, liveChartEl, false);
    if (isModalOpen()) {
      renderChart(data, liveChartFullEl, true);
    }

    processPendingLimitOrders();
    refreshPortfolioUI();
  } catch (err) {
    currentPriceEl.textContent = "Error syncing market feed.";
    showToast("Error loading data: " + err.message);
  }
}

// === Portfolio Calculations & UI Updates ===
function computePortfolioStats() {
  let holdingsVal = 0;
  let totalUnrealized = 0;
  const openSymbols = Object.keys(state.positions).filter((s) => state.positions[s]?.qty > 0);

  for (const sym of openSymbols) {
    const pos = state.positions[sym];
    const price = sym === currentSymbol ? livePrice : (state.prices[sym] || pos.avgPrice);
    holdingsVal += pos.qty * price;
    totalUnrealized += (price - pos.avgPrice) * pos.qty;
  }

  const totalEquity = state.cash + holdingsVal;
  const totalReturnPct = ((totalEquity - INITIAL_CASH) / INITIAL_CASH) * 100;
  const totalPnl = state.realizedPnl + totalUnrealized;

  return {
    openSymbols,
    holdingsVal,
    totalUnrealized,
    totalEquity,
    totalReturnPct,
    totalPnl
  };
}

function updateOrderSummary() {
  const qty = Math.max(1, parseInt(quantityInput.value, 10) || 1);
  const execPrice =
    orderType === "LIMIT" && Number(limitPriceInput.value) > 0
      ? Number(limitPriceInput.value)
      : livePrice;

  const estTotal = qty * execPrice;
  const afterBuy = state.cash - estTotal;
  const maxBuy = execPrice > 0 ? Math.floor(state.cash / execPrice) : 0;

  maxAffordableHint.textContent = `Max Buy: ${maxBuy}`;
  summaryPriceEl.textContent = execPrice > 0 ? fmtMoney(execPrice) : "--";
  summaryTotalEl.textContent = execPrice > 0 ? fmtMoney(estTotal) : "--";
  summaryAfterBuyEl.textContent = execPrice > 0 ? fmtMoney(afterBuy) : "--";
  summaryAfterBuyEl.style.color = afterBuy < 0 ? "var(--sell-color)" : "var(--text-primary)";
}

function refreshPortfolioUI() {
  const stats = computePortfolioStats();
  const activePos = state.positions[currentSymbol] || { qty: 0, avgPrice: 0 };

  // Price & Day Change
  currentPriceValEl.textContent = livePrice > 0 ? fmtMoney(livePrice) : "--";
  if (marketData) {
    const dayPct = Number(marketData.day_change_pct || 0);
    const daySign = dayPct > 0 ? "+" : "";
    dayChangeBadgeEl.textContent = `${daySign}${dayPct.toFixed(2)}%`;
    dayChangeBadgeEl.className = `micro-label badge-pill ${dayPct >= 0 ? "pos" : "neg"}`;
    currentPriceEl.textContent = `180D Range: ${fmtMoney(marketData.period_low)} – ${fmtMoney(marketData.period_high)}`;
  }

  // Equity, Cash, P&L
  totalEquityEl.textContent = fmtMoney(stats.totalEquity);
  const retSign = stats.totalReturnPct > 0 ? "+" : "";
  totalReturnBadgeEl.textContent = `${retSign}${stats.totalReturnPct.toFixed(2)}%`;
  totalReturnBadgeEl.className = `micro-label badge-pill ${stats.totalReturnPct >= 0 ? "pos" : "neg"}`;

  holdingsValueEl.textContent = fmtMoney(stats.holdingsVal);
  balanceEl.textContent = fmtMoney(state.cash);
  holdingsCountEl.textContent = activePos.qty;
  avgCostValEl.textContent = fmtMoney(activePos.avgPrice);

  pnlEl.textContent = fmtSignedMoney(state.realizedPnl);
  pnlEl.style.color = state.realizedPnl > 0 ? "var(--buy-color)" : state.realizedPnl < 0 ? "var(--sell-color)" : "var(--text-primary)";
  unrealizedPnlEl.textContent = fmtSignedMoney(stats.totalUnrealized);
  unrealizedPnlEl.style.color = stats.totalUnrealized > 0 ? "var(--buy-color)" : stats.totalUnrealized < 0 ? "var(--sell-color)" : "var(--text-primary)";

  renderHoldingsTable(stats.openSymbols);
  renderOrdersTable();
  renderTradeHistoryTable();
  updateOrderSummary();
}

function renderHoldingsTable(openSymbols) {
  positionsTabCount.textContent = openSymbols.length;

  if (openSymbols.length === 0) {
    holdingsTableBody.innerHTML = `<tr class="empty-row"><td colspan="7">No open positions yet. Buy shares above to build your demo portfolio.</td></tr>`;
    return;
  }

  holdingsTableBody.innerHTML = openSymbols
    .map((sym) => {
      const pos = state.positions[sym];
      const price = sym === currentSymbol ? livePrice : (state.prices[sym] || pos.avgPrice);
      const mktVal = pos.qty * price;
      const unreal = (price - pos.avgPrice) * pos.qty;
      const cls = unreal >= 0 ? "pos-text" : "neg-text";

      return `<tr>
        <td><strong>${sym}</strong></td>
        <td>${pos.qty}</td>
        <td>${fmtMoney(pos.avgPrice)}</td>
        <td>${fmtMoney(price)}</td>
        <td>${fmtMoney(mktVal)}</td>
        <td class="${cls}">${fmtSignedMoney(unreal)}</td>
        <td>
          <button type="button" class="mini-btn switch-pos-btn" data-sym="${sym}">Chart</button>
          <button type="button" class="mini-btn close-pos-btn" data-sym="${sym}">Square Off</button>
        </td>
      </tr>`;
    })
    .join("");
}

function renderOrdersTable() {
  ordersTabCount.textContent = state.pendingOrders.length;

  if (state.pendingOrders.length === 0) {
    ordersTableBody.innerHTML = `<tr class="empty-row"><td colspan="6">No pending limit orders. Switch to "Limit Order" in the ticket to queue one.</td></tr>`;
    return;
  }

  ordersTableBody.innerHTML = state.pendingOrders
    .map((ord) => {
      const tagClass = ord.side.toLowerCase();
      return `<tr>
        <td><span class="action-tag ${tagClass}">${ord.side}</span></td>
        <td>${ord.symbol}</td>
        <td>${ord.qty}</td>
        <td>${fmtMoney(ord.limitPrice)}</td>
        <td>${ord.createdAt}</td>
        <td>
          <button type="button" class="mini-btn fill-order-btn" data-id="${ord.id}">Fill Now</button>
          <button type="button" class="mini-btn cancel-order-btn" data-id="${ord.id}">Cancel</button>
        </td>
      </tr>`;
    })
    .join("");
}

function renderTradeHistoryTable() {
  tradeCountBadge.textContent = state.trades.length;

  if (state.trades.length === 0) {
    tradeTableBody.innerHTML = `<tr class="empty-row"><td colspan="8">No trades executed yet. Use Buy or Sell above to start simulating.</td></tr>`;
    return;
  }

  tradeTableBody.innerHTML = state.trades
    .map((t) => {
      const tagClass = t.action.toLowerCase();
      const pnlStr = t.realizedPnl === null ? "—" : fmtSignedMoney(t.realizedPnl);
      const pnlCls = t.realizedPnl === null ? "" : t.realizedPnl >= 0 ? "pos-text" : "neg-text";
      return `<tr>
        <td><span class="action-tag ${tagClass}">${t.action}</span></td>
        <td>${t.orderType}</td>
        <td>${t.symbol}</td>
        <td>${t.qty}</td>
        <td>${fmtMoney(t.price)}</td>
        <td>${fmtMoney(t.total)}</td>
        <td class="${pnlCls}">${pnlStr}</td>
        <td>${t.time}</td>
      </tr>`;
    })
    .join("");
}

// === Trade Execution Engine ===
function executeTrade(side, sym, qty, execPrice, modeLabel = "MARKET") {
  const total = qty * execPrice;
  const pos = state.positions[sym] || { qty: 0, avgPrice: 0 };

  if (side === "BUY") {
    if (total > state.cash) {
      showToast(`Insufficient cash: need ${fmtMoney(total)}, available ${fmtMoney(state.cash)}.`);
      return false;
    }

    const newQty = pos.qty + qty;
    const newAvg = ((pos.qty * pos.avgPrice) + total) / newQty;
    state.cash -= total;
    state.positions[sym] = { qty: newQty, avgPrice: newAvg };

    const newTrade = {
      action: "BUY",
      orderType: modeLabel,
      symbol: sym,
      qty,
      price: execPrice,
      total,
      realizedPnl: null,
      time: new Date().toLocaleTimeString()
    };
    state.trades.unshift(newTrade);
    showToast(`Executed BUY ${qty} ${sym} @ ${fmtMoney(execPrice)}`);
    saveAccountState(newTrade);
    refreshPortfolioUI();
    return true;
  } else {
    if (pos.qty < qty) {
      showToast(`Insufficient ${sym} shares: held ${pos.qty}, tried to sell ${qty}.`);
      return false;
    }

    const realized = (execPrice - pos.avgPrice) * qty;
    state.realizedPnl += realized;
    state.cash += total;

    const remainingQty = pos.qty - qty;
    if (remainingQty === 0) {
      delete state.positions[sym];
    } else {
      state.positions[sym] = { qty: remainingQty, avgPrice: pos.avgPrice };
    }

    const newTrade = {
      action: "SELL",
      orderType: modeLabel,
      symbol: sym,
      qty,
      price: execPrice,
      total,
      realizedPnl: realized,
      time: new Date().toLocaleTimeString()
    };
    state.trades.unshift(newTrade);
    showToast(`Executed SELL ${qty} ${sym} @ ${fmtMoney(execPrice)} (P&L: ${fmtSignedMoney(realized)})`);
    saveAccountState(newTrade);
    refreshPortfolioUI();
    return true;
  }
}

function submitOrder(side) {
  if (!livePrice || livePrice <= 0) {
    return showToast("Waiting for live price before placing orders.");
  }

  const qty = parseInt(quantityInput.value, 10);
  if (!qty || qty < 1) {
    return showToast("Enter a valid quantity (minimum 1 share).");
  }

  if (orderType === "MARKET") {
    executeTrade(side, currentSymbol, qty, livePrice, "MARKET");
    return;
  }

  const limitPrice = Number(limitPriceInput.value);
  if (!limitPrice || limitPrice <= 0) {
    return showToast("Enter a valid limit price.");
  }

  // Marketable limit order checks
  if (side === "BUY" && limitPrice >= livePrice) {
    executeTrade("BUY", currentSymbol, qty, livePrice, "LIMIT");
    return;
  }
  if (side === "SELL" && limitPrice <= livePrice) {
    executeTrade("SELL", currentSymbol, qty, livePrice, "LIMIT");
    return;
  }

  // Validate capacity before queuing
  if (side === "BUY" && qty * limitPrice > state.cash) {
    return showToast("Insufficient cash for this queued Buy Limit order.");
  }
  const held = state.positions[currentSymbol]?.qty || 0;
  if (side === "SELL" && held < qty) {
    return showToast(`You only hold ${held} shares of ${currentSymbol} to queue a Sell Limit.`);
  }

  state.pendingOrders.unshift({
    id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    side,
    symbol: currentSymbol,
    qty,
    limitPrice,
    createdAt: new Date().toLocaleTimeString()
  });
  saveAccountState();
  refreshPortfolioUI();
  showToast(`Queued ${side} LIMIT: ${qty} ${currentSymbol} @ ${fmtMoney(limitPrice)}`);
}

function processPendingLimitOrders() {
  if (!livePrice || state.pendingOrders.length === 0) return;
  const remaining = [];

  for (const ord of state.pendingOrders) {
    if (ord.symbol !== currentSymbol) {
      remaining.push(ord);
      continue;
    }

    const buyTriggered = ord.side === "BUY" && livePrice <= ord.limitPrice;
    const sellTriggered = ord.side === "SELL" && livePrice >= ord.limitPrice;

    if (buyTriggered || sellTriggered) {
      executeTrade(ord.side, ord.symbol, ord.qty, livePrice, "LIMIT");
    } else {
      remaining.push(ord);
    }
  }

  state.pendingOrders = remaining;
  saveAccountState();
}

// === Event Listeners ===
orderTypeButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    orderType = btn.dataset.orderType;
    orderTypeButtons.forEach((b) => b.classList.toggle("active", b === btn));
    limitPriceWrap.style.display = orderType === "LIMIT" ? "flex" : "none";
    if (orderType === "LIMIT" && livePrice > 0) {
      limitPriceInput.value = livePrice.toFixed(2);
    }
    updateOrderSummary();
  });
});

qtyChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    quantityInput.value = chip.dataset.qty;
    qtyChips.forEach((c) => c.classList.toggle("active", c === chip));
    updateOrderSummary();
  });
});

allocChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const pct = Number(chip.dataset.pct);
    if (pct === 1) {
      const held = state.positions[currentSymbol]?.qty || 0;
      if (held > 0) {
        quantityInput.value = held;
      } else {
        showToast(`You don't hold any ${currentSymbol} shares yet.`);
      }
    } else if (livePrice > 0) {
      const qty = Math.max(1, Math.floor((state.cash * pct) / livePrice));
      quantityInput.value = qty;
    }
    qtyChips.forEach((c) => c.classList.remove("active"));
    updateOrderSummary();
  });
});

quantityInput.addEventListener("input", updateOrderSummary);
if (limitPriceInput) limitPriceInput.addEventListener("input", updateOrderSummary);

buyBtn.addEventListener("click", () => submitOrder("BUY"));
sellBtn.addEventListener("click", () => submitOrder("SELL"));

resetBtn.addEventListener("click", async () => {
  if (!confirm("Reset your demo account back to ₹10,00,000 and clear all positions?")) return;
  state = defaultState();
  if (livePrice > 0) state.prices[currentSymbol] = livePrice;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (storageMode === "supabase") {
    try {
      await fetch("/api/demo/reset", { method: "POST" });
    } catch (err) {
      console.warn("Supabase reset warning:", err);
    }
  }
  refreshPortfolioUI();
  showToast("Demo account reset to ₹10,00,000.");
});

// Ticker Switcher
switchSymbolBtn.addEventListener("click", () => {
  loadSymbolData(demoSymbolInput.value);
});

demoSymbolInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    loadSymbolData(demoSymbolInput.value);
  }
});

tickerChips.forEach((chip) => {
  chip.addEventListener("click", () => loadSymbolData(chip.dataset.symbol));
});

refreshFeedBtn.addEventListener("click", () => loadSymbolData(currentSymbol));

// Simulated Live Tick Toggle
liveTickToggle.addEventListener("click", () => {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
    liveTickToggle.setAttribute("aria-pressed", "false");
    liveTickLed.className = "led-dot led-muted";
    liveTickLabel.textContent = "Sim Tick: OFF";
    if (marketData) {
      livePrice = Number(marketData.last_close);
      state.prices[currentSymbol] = livePrice;
      refreshPortfolioUI();
    }
    return;
  }

  liveTickToggle.setAttribute("aria-pressed", "true");
  liveTickLed.className = "led-dot led-live";
  liveTickLabel.textContent = "Sim Tick: ON";

  tickTimer = setInterval(() => {
    if (!livePrice) return;
    const drift = (Math.random() - 0.49) * 0.0035;
    livePrice = Math.max(1, Number((livePrice * (1 + drift)).toFixed(2)));
    state.prices[currentSymbol] = livePrice;
    processPendingLimitOrders();
    refreshPortfolioUI();
  }, 2500);
});

// Portfolio Tabs
tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.tab;
    tabButtons.forEach((b) => b.classList.toggle("active", b === btn));
    tabPanels.forEach((p) => {
      p.style.display = p.id === `tab-${target}` ? "block" : "none";
    });
  });
});

// Delegated Table Actions (Positions & Limit Orders)
holdingsTableBody.addEventListener("click", (e) => {
  const switchBtn = e.target.closest(".switch-pos-btn");
  if (switchBtn) {
    loadSymbolData(switchBtn.dataset.sym);
    return;
  }
  const closeBtn = e.target.closest(".close-pos-btn");
  if (closeBtn) {
    const sym = closeBtn.dataset.sym;
    const pos = state.positions[sym];
    if (!pos) return;
    const execPrice = sym === currentSymbol ? livePrice : (state.prices[sym] || pos.avgPrice);
    executeTrade("SELL", sym, pos.qty, execPrice, "SQUARE-OFF");
  }
});

ordersTableBody.addEventListener("click", (e) => {
  const cancelBtn = e.target.closest(".cancel-order-btn");
  if (cancelBtn) {
    state.pendingOrders = state.pendingOrders.filter((o) => o.id !== cancelBtn.dataset.id);
    saveAccountState();
    refreshPortfolioUI();
    showToast("Limit order cancelled.");
    return;
  }
  const fillBtn = e.target.closest(".fill-order-btn");
  if (fillBtn) {
    const ord = state.pendingOrders.find((o) => o.id === fillBtn.dataset.id);
    if (!ord) return;
    const execPrice = ord.symbol === currentSymbol ? livePrice : (state.prices[ord.symbol] || ord.limitPrice);
    if (executeTrade(ord.side, ord.symbol, ord.qty, execPrice, "MARKET-FILL")) {
      state.pendingOrders = state.pendingOrders.filter((o) => o.id !== ord.id);
      saveAccountState();
      refreshPortfolioUI();
    }
  }
});

// Big-Screen Chart Modal
function openDemoModal() {
  if (!marketData || !demoChartModal) return;
  if (demoChartModalTitle) demoChartModalTitle.textContent = `${currentSymbol} — Live & Forecast Chart`;
  demoChartModal.style.display = "flex";
  document.body.style.overflow = "hidden";
  requestAnimationFrame(() => renderChart(marketData, liveChartFullEl, true));
}

function closeDemoModal() {
  if (!demoChartModal) return;
  demoChartModal.style.display = "none";
  document.body.style.overflow = "";
  if (liveChartFullEl) Plotly.purge(liveChartFullEl);
}

if (openDemoChartBtn) openDemoChartBtn.addEventListener("click", openDemoModal);
if (closeDemoChartBtn) closeDemoChartBtn.addEventListener("click", closeDemoModal);

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && isModalOpen()) closeDemoModal();
});

// PDF System Report Download
if (downloadPdfBtn) {
  downloadPdfBtn.addEventListener("click", async () => {
    const stats = computePortfolioStats();
    const signalLabel = marketData ? `${marketData.signal} (${Number(marketData.accuracy).toFixed(1)}% conf)` : "N/A";

    const holdingRows = stats.openSymbols.map((sym) => {
      const pos = state.positions[sym];
      const price = sym === currentSymbol ? livePrice : (state.prices[sym] || pos.avgPrice);
      const unreal = (price - pos.avgPrice) * pos.qty;
      return [
        sym,
        String(pos.qty),
        fmtMoney(pos.avgPrice),
        fmtMoney(price),
        fmtMoney(pos.qty * price),
        fmtSignedMoney(unreal)
      ];
    });

    const tradeRows = state.trades.slice(0, 30).map((t) => [
      t.action,
      t.orderType,
      t.symbol,
      String(t.qty),
      fmtMoney(t.price),
      fmtMoney(t.total),
      t.realizedPnl === null ? "--" : fmtSignedMoney(t.realizedPnl),
      t.time
    ]);

    downloadPdfBtn.disabled = true;
    try {
      await downloadSystemReportPdf({
        filename: `${currentSymbol}_demo_trading_report.pdf`,
        reportTitle: `Demo Trading System Report — ${currentSymbol}`,
        subtitle: `Equity: ${fmtMoney(stats.totalEquity)} | Signal: ${marketData ? marketData.signal : "N/A"}`,
        chartEl: liveChartEl,
        kpis: [
          { label: "Active Ticker & Price", value: `${currentSymbol} @ ${fmtMoney(livePrice)}` },
          { label: "Aligned AI Signal", value: signalLabel },
          { label: "Total Portfolio Equity", value: `${fmtMoney(stats.totalEquity)} (${stats.totalReturnPct.toFixed(2)}%)` },
          { label: "Available Cash", value: fmtMoney(state.cash) },
          { label: "Holdings Market Value", value: fmtMoney(stats.holdingsVal) },
          { label: "Realized / Unrealized P&L", value: `${fmtSignedMoney(state.realizedPnl)} / ${fmtSignedMoney(stats.totalUnrealized)}` }
        ],
        tables: [
          {
            title: "Open Portfolio Positions",
            headers: ["Symbol", "Qty", "Avg Cost", "Live Price", "Market Value", "Unrealized P&L"],
            rows: holdingRows
          },
          {
            title: "Trade Execution Log",
            headers: ["Action", "Type", "Stock", "Qty", "Price", "Total", "Realized P&L", "Time"],
            rows: tradeRows
          }
        ],
        fallbackSections: [
          [
            "PORTFOLIO & TELEMETRY SUMMARY",
            [
              `Active Ticker: ${currentSymbol} | Price: ${fmtMoney(livePrice)} | AI Signal: ${signalLabel}`,
              `Total Equity: ${fmtMoney(stats.totalEquity)} (${stats.totalReturnPct.toFixed(2)}%) | Cash: ${fmtMoney(state.cash)}`,
              `Realized P&L: ${fmtSignedMoney(state.realizedPnl)} | Unrealized P&L: ${fmtSignedMoney(stats.totalUnrealized)}`
            ]
          ],
          [
            "OPEN POSITIONS",
            holdingRows.length > 0
              ? holdingRows.map((r) => r.join(" | "))
              : ["No open positions."]
          ],
          [
            "TRADE EXECUTION LOG",
            tradeRows.length > 0
              ? tradeRows.map((r) => r.join(" | "))
              : ["No trades executed yet."]
          ]
        ]
      });
      showToast("System report PDF downloaded.");
    } catch (err) {
      showToast("Could not generate PDF: " + err.message);
    } finally {
      downloadPdfBtn.disabled = false;
    }
  });
}

backBtn.addEventListener("click", () => {
  window.location.href = "/";
});

window.addEventListener("resize", () => {
  if (marketData && liveChartEl.data) {
    Plotly.Plots.resize(liveChartEl);
  }
  if (isModalOpen() && liveChartFullEl && liveChartFullEl.data) {
    Plotly.Plots.resize(liveChartFullEl);
  }
});

// Initialize
refreshPortfolioUI();
initDemoAccount().then(() => loadSymbolData(currentSymbol));
