// DOM elements
const predictBtn = document.getElementById("predictBtn");
const symbolInput = document.getElementById("symbolInput");
const latestCloseDiv = document.getElementById("latestClose");
const metricsContainer = document.getElementById("metricsContainer");
const workspaceGrid = document.getElementById("workspaceGrid");
const forecastSection = document.getElementById("forecastSection");
const forecastTableContainer = document.getElementById("forecastTableContainer");
const signalCardWrapper = document.getElementById("signalCardWrapper");
const accuracyCard = document.getElementById("accuracyCard");
const riskCard = document.getElementById("riskCard");
const chartSection = document.getElementById("chartSection");
const plotlyChart = document.getElementById("plotlyChart");
const openChartBtn = document.getElementById("openChartBtn");
const downloadReportBtn = document.getElementById("downloadReportBtn");
const chartModal = document.getElementById("chartModal");
const closeChartBtn = document.getElementById("closeChartBtn");
const chartModalTitle = document.getElementById("chartModalTitle");
const plotlyChartFull = document.getElementById("plotlyChartFull");
const errorDiv = document.getElementById("error");
const demoBtn = document.getElementById("demoBtn");
const loadingBanner = document.getElementById("loadingBanner");
const loadingText = document.getElementById("loadingText");
const emptyState = document.getElementById("emptyState");
const themeToggle = document.getElementById("themeToggle");
const chipButtons = document.querySelectorAll(".chip-btn");

let lastPredictionData = null;

// === Theme Management ===
function syncThemeButtonLabel() {
  if (!themeToggle) return;
  const isLight = document.body.classList.contains("light");
  const label = themeToggle.querySelector(".theme-label");
  if (label) {
    label.textContent = isLight ? "Dark Studio" : "Light Mode";
  }
}

if (localStorage.getItem("theme") === "light") {
  document.body.classList.add("light");
}
syncThemeButtonLabel();

if (themeToggle) {
  themeToggle.addEventListener("click", () => {
    document.body.classList.toggle("light");
    localStorage.setItem("theme", document.body.classList.contains("light") ? "light" : "dark");
    syncThemeButtonLabel();
    if (lastPredictionData) {
      renderChart(lastPredictionData, plotlyChart, false);
      if (isChartModalOpen()) {
        renderChart(lastPredictionData, plotlyChartFull, true);
      }
    }
  });
}

// === Demo Account Navigation ===
if (demoBtn) {
  demoBtn.addEventListener("click", () => {
    const symbolInputVal = symbolInput.value.trim().toUpperCase();
    const symbol = symbolInputVal || "AAPL";
    window.location.href = `/demo?symbol=${encodeURIComponent(symbol)}`;
  });
}

// === Helpers ===
function f(x) {
  return Number(x).toFixed(2);
}

function showError(msg) {
  loadingBanner.style.display = "none";
  errorDiv.style.display = "block";
  errorDiv.textContent = msg;
}

function resetView() {
  errorDiv.style.display = "none";
  metricsContainer.style.display = "none";
  workspaceGrid.style.display = "none";
  forecastSection.style.display = "none";
  chartSection.style.display = "none";
  if (emptyState) emptyState.style.display = "none";

  latestCloseDiv.innerHTML = "";
  signalCardWrapper.innerHTML = "";
  accuracyCard.innerHTML = "";
  riskCard.innerHTML = "";
  forecastTableContainer.innerHTML = "";
  plotlyChart.innerHTML = "";
}

function buildSignalMeterSVG(signal, colorClass) {
  // Angle/endpoint for VU needle: SELL (-40deg), HOLD (0deg), BUY (+40deg)
  let x2 = 120;
  let y2 = 24;
  let stroke = "#fbbf24";
  if (colorClass === "buy") {
    x2 = 166;
    y2 = 42;
    stroke = "#34d399";
  } else if (colorClass === "sell") {
    x2 = 74;
    y2 = 42;
    stroke = "#ff5a36";
  }

  return `
    <div class="metric-head">
      <span class="micro-label">AI SIGNAL // VU</span>
      <span class="signal-pill ${colorClass}">${signal}</span>
    </div>
    <div class="signal-vu-wrap">
      <svg viewBox="0 0 240 105" class="vu-svg" aria-hidden="true" style="max-width:190px;">
        <path d="M 32 92 A 88 88 0 0 1 208 92" fill="none" stroke="rgba(255,94,36,0.22)" stroke-width="2" stroke-dasharray="3 5"/>
        <path d="M 46 92 A 74 74 0 0 1 194 92" fill="none" stroke="rgba(255,138,76,0.45)" stroke-width="1.5"/>
        <text x="26" y="96" fill="currentColor" opacity="0.5" font-size="9" font-family="JetBrains Mono">SELL</text>
        <text x="108" y="18" fill="currentColor" opacity="0.5" font-size="9" font-family="JetBrains Mono">HOLD</text>
        <text x="193" y="96" fill="currentColor" opacity="0.5" font-size="9" font-family="JetBrains Mono">BUY</text>
        <line x1="120" y1="94" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="3" stroke-linecap="round"/>
        <circle cx="120" cy="94" r="5.5" fill="${stroke}"/>
      </svg>
    </div>
  `;
}

function isChartModalOpen() {
  return Boolean(chartModal && chartModal.style.display !== "none");
}

function openBigChart() {
  if (!lastPredictionData || !chartModal) return;
  if (chartModalTitle) {
    chartModalTitle.textContent = `${lastPredictionData.symbol} — Stock Price Chart`;
  }
  chartModal.style.display = "flex";
  document.body.style.overflow = "hidden";
  requestAnimationFrame(() => {
    renderChart(lastPredictionData, plotlyChartFull, true);
  });
}

function closeBigChart() {
  if (!chartModal) return;
  chartModal.style.display = "none";
  document.body.style.overflow = "";
  if (plotlyChartFull) {
    Plotly.purge(plotlyChartFull);
  }
}

function renderChart(data, targetEl = plotlyChart, isExpanded = false) {
  const isLight = document.body.classList.contains("light");
  const isMobile = window.innerWidth < 640;

  const textColor = isLight ? "#1a1e24" : "#d9dee6";
  const gridColor = isLight ? "rgba(0, 0, 0, 0.07)" : "rgba(255, 255, 255, 0.06)";
  const upColor = isLight ? "#059669" : "#34d399";
  const downColor = isLight ? "#dc2626" : "#ff5a36";
  const forecastColor = isLight ? "#f04e18" : "#ff7840";
  const ciFill = isLight ? "rgba(240, 78, 24, 0.14)" : "rgba(255, 94, 36, 0.17)";
  const hoverBg = isLight ? "#ffffff" : "#181b20";

  const traceCandlestick = {
    x: data.hist_dates,
    open: data.hist_open || data.hist_values.map((v) => v * 0.995),
    high: data.hist_high || data.hist_values.map((v) => v * 1.005),
    low: data.hist_low || data.hist_values.map((v) => v * 0.995),
    close: data.hist_close || data.hist_values,
    type: "candlestick",
    name: "Historical",
    increasing: { line: { color: upColor }, fillcolor: upColor },
    decreasing: { line: { color: downColor }, fillcolor: downColor },
    hoverlabel: { bgcolor: hoverBg, font: { color: textColor } }
  };

  const traceForecastLine = {
    x: data.future_dates,
    y: data.forecast,
    mode: "lines+markers",
    name: "7D Forecast",
    line: { color: forecastColor, dash: "dot", width: isExpanded ? 3 : 2.5 },
    marker: { color: forecastColor, size: isExpanded ? 7 : 6 }
  };

  const traceCI = {
    x: data.future_dates.concat(data.future_dates.slice().reverse()),
    y: data.upper.concat(data.lower.slice().reverse()),
    fill: "toself",
    fillcolor: ciFill,
    line: { color: "transparent" },
    hoverinfo: "skip",
    showlegend: true,
    name: "Confidence Band"
  };

  const layout = {
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(0,0,0,0)",
    font: { color: textColor, family: "Inter, sans-serif", size: isMobile ? 11 : 12 },
    title: {
      text: `${data.symbol} — 180D History & 7D Projection`,
      x: 0.01,
      xanchor: "left",
      y: 0.97,
      font: {
        family: "Space Grotesk, sans-serif",
        size: isMobile ? 13 : isExpanded ? 17 : 15,
        color: textColor
      }
    },
    xaxis: {
      title: isMobile && !isExpanded ? "" : "Date",
      gridcolor: gridColor,
      zerolinecolor: gridColor,
      rangeslider: { visible: isExpanded && !isMobile }
    },
    yaxis: {
      title: isMobile && !isExpanded ? "" : "Price (INR)",
      gridcolor: gridColor,
      zerolinecolor: gridColor
    },
    legend: {
      orientation: "h",
      y: isMobile ? -0.22 : -0.14,
      x: 0.5,
      xanchor: "center"
    },
    margin: isMobile
      ? { l: 44, r: 14, t: 54, b: 64 }
      : { l: 62, r: 24, t: 58, b: isExpanded ? 72 : 56 },
    hovermode: "x unified"
  };

  Plotly.newPlot(targetEl, [traceCandlestick, traceForecastLine, traceCI], layout, {
    responsive: true,
    displayModeBar: isExpanded || !isMobile
  });
}

async function runPrediction(rawSymbol) {
  const symbol = (rawSymbol ?? symbolInput.value).trim().toUpperCase();
  if (!symbol) {
    showError("Please enter a stock symbol (e.g., AAPL, TCS, INFY).");
    return;
  }

  symbolInput.value = symbol;
  chipButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.symbol === symbol);
  });

  resetView();
  if (loadingText) {
    loadingText.textContent = `Fetching 180-day market history for ${symbol} and fitting SARIMAX model…`;
  }
  loadingBanner.style.display = "flex";
  predictBtn.disabled = true;

  try {
    const res = await fetch("/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbol })
    });

    const data = await res.json();

    if (!res.ok) {
      showError(data.error || "Error fetching data");
      return;
    }

    lastPredictionData = data;
    loadingBanner.style.display = "none";

    // Calculate projected 7-day delta for richer context
    const finalForecast = data.forecast[data.forecast.length - 1];
    const deltaPct = ((finalForecast - data.last_close) / data.last_close) * 100;
    const deltaSign = deltaPct >= 0 ? "+" : "";

    // === Metrics Cards ===
    metricsContainer.style.display = "grid";

    latestCloseDiv.innerHTML = `
      <div class="metric-head">
        <span class="micro-label">LATEST CLOSE</span>
        <span class="micro-label badge-pill">${data.symbol}</span>
      </div>
      <div class="metric-value">₹${f(data.last_close)}</div>
      <div class="metric-sub">7D target: ₹${f(finalForecast)} (${deltaSign}${deltaPct.toFixed(2)}%)</div>
    `;

    signalCardWrapper.innerHTML = buildSignalMeterSVG(data.signal, data.color_class);

    accuracyCard.innerHTML = `
      <div class="metric-head">
        <span class="micro-label">MODEL CONFIDENCE</span>
        <span class="led-dot led-amber" aria-hidden="true"></span>
      </div>
      <div class="metric-value">${f(data.accuracy)}%</div>
      <div class="metric-sub">Derived from 95% confidence interval spread</div>
    `;

    const riskClass = `risk-${String(data.risk || "medium").toLowerCase()}`;
    riskCard.innerHTML = `
      <div class="metric-head">
        <span class="micro-label">VOLATILITY RISK</span>
        <span class="risk-badge ${riskClass}">${data.risk}</span>
      </div>
      <div class="metric-value">${data.risk}</div>
      <div class="metric-sub">Relative forecast band dispersion</div>
    `;

    // === Forecast Table ===
    let tableHtml = `<table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Predicted</th>
          <th>Lower</th>
          <th>Upper</th>
        </tr>
      </thead>
      <tbody>`;

    for (let i = 0; i < data.future_dates.length; i++) {
      tableHtml += `<tr>
        <td>${data.future_dates[i]}</td>
        <td>₹${f(data.forecast[i])}</td>
        <td>₹${f(data.lower[i])}</td>
        <td>₹${f(data.upper[i])}</td>
      </tr>`;
    }

    tableHtml += `</tbody></table>`;
    forecastTableContainer.innerHTML = tableHtml;

    // === Show Workspace Grid & Render Chart ===
    workspaceGrid.style.display = "grid";
    chartSection.style.display = "flex";
    forecastSection.style.display = "flex";

    renderChart(data);
  } catch (err) {
    showError("Error: " + err.message);
  } finally {
    predictBtn.disabled = false;
  }
}

// === Event Listeners ===
predictBtn.addEventListener("click", () => runPrediction());

symbolInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    runPrediction();
  }
});

chipButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    runPrediction(btn.dataset.symbol);
  });
});

if (openChartBtn) {
  openChartBtn.addEventListener("click", openBigChart);
}

if (downloadReportBtn) {
  downloadReportBtn.addEventListener("click", async () => {
    if (!lastPredictionData) return;
    const d = lastPredictionData;
    const finalForecast = d.forecast[d.forecast.length - 1];
    const deltaPct = (((finalForecast - d.last_close) / d.last_close) * 100).toFixed(2);
    const deltaSign = Number(deltaPct) >= 0 ? "+" : "";

    const rows = d.future_dates.map((dt, idx) => [
      dt,
      `INR ${f(d.forecast[idx])}`,
      `INR ${f(d.lower[idx])}`,
      `INR ${f(d.upper[idx])}`
    ]);

    downloadReportBtn.disabled = true;
    try {
      await downloadSystemReportPdf({
        filename: `${d.symbol}_forecast_report.pdf`,
        reportTitle: `Forecast Telemetry Report — ${d.symbol}`,
        subtitle: `Signal: ${d.signal} | Confidence: ${f(d.accuracy)}%`,
        chartEl: plotlyChart,
        kpis: [
          { label: "Ticker Symbol", value: d.symbol },
          { label: "Latest Close", value: `INR ${f(d.last_close)}` },
          { label: "7-Day Target", value: `INR ${f(finalForecast)} (${deltaSign}${deltaPct}%)` },
          { label: "AI Signal", value: d.signal },
          { label: "Model Confidence", value: `${f(d.accuracy)}%` },
          { label: "Volatility Risk", value: d.risk },
          { label: "RSI (14) / SMA (20)", value: `${d.rsi_14 ?? "--"} / INR ${d.latest_sma20 ? f(d.latest_sma20) : "--"}` },
          { label: "180D Range", value: `INR ${f(d.period_low ?? d.last_close)} - ${f(d.period_high ?? d.last_close)}` }
        ],
        tables: [
          {
            title: "7-Day SARIMAX Forecast & Confidence Intervals",
            headers: ["Date", "Predicted Close", "Lower Bound (95%)", "Upper Bound (95%)"],
            rows
          }
        ],
        fallbackSections: [
          [
            "FORECAST TELEMETRY SUMMARY",
            [
              `Symbol: ${d.symbol} | Latest Close: INR ${f(d.last_close)} | 7D Target: INR ${f(finalForecast)} (${deltaSign}${deltaPct}%)`,
              `AI Signal: ${d.signal} | Model Confidence: ${f(d.accuracy)}% | Risk Level: ${d.risk}`,
              `RSI (14): ${d.rsi_14 ?? "--"} | SMA (20): INR ${d.latest_sma20 ? f(d.latest_sma20) : "--"}`
            ]
          ],
          [
            "NEXT 7 DAYS FORECAST",
            rows.map((r) => `${r[0]}  |  Pred: ${r[1]}  |  Low: ${r[2]}  |  High: ${r[3]}`)
          ]
        ]
      });
    } catch (err) {
      showError("Could not generate PDF report: " + err.message);
    } finally {
      downloadReportBtn.disabled = false;
    }
  });
}

if (closeChartBtn) {
  closeChartBtn.addEventListener("click", closeBigChart);
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && isChartModalOpen()) {
    closeBigChart();
  }
});

window.addEventListener("resize", () => {
  if (lastPredictionData && plotlyChart.data) {
    Plotly.Plots.resize(plotlyChart);
  }
  if (isChartModalOpen() && plotlyChartFull && plotlyChartFull.data) {
    Plotly.Plots.resize(plotlyChartFull);
  }
});
