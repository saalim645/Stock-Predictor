// DOM elements
const predictBtn = document.getElementById("predictBtn");
const symbolInput = document.getElementById("symbolInput");
const latestCloseDiv = document.getElementById("latestClose");
const metricsContainer = document.getElementById("metricsContainer");
const forecastSection = document.getElementById("forecastSection");
const forecastTableContainer = document.getElementById("forecastTableContainer");
const signalCardWrapper = document.getElementById("signalCardWrapper");
const accuracyCard = document.getElementById("accuracyCard");
const riskCard = document.getElementById("riskCard");
const chartSection = document.getElementById("chartSection");
const plotlyChart = document.getElementById("plotlyChart");
const errorDiv = document.getElementById("error");

// Helper: Show error message
function showError(msg) {
  errorDiv.style.display = "block";
  errorDiv.textContent = msg;
}

// Helper: Reset UI
function resetView() {
  errorDiv.style.display = "none";
  metricsContainer.style.display = "none";
  forecastSection.style.display = "none";
  chartSection.style.display = "none";

  latestCloseDiv.innerHTML = "";
  signalCardWrapper.innerHTML = "";
  accuracyCard.innerHTML = "";
  riskCard.innerHTML = "";
  forecastTableContainer.innerHTML = "";
  plotlyChart.innerHTML = "";
}

// Helper: Format number to 2 decimals
function f(x) {
  return Number(x).toFixed(2);
}

// Event listener for Predict button
predictBtn.addEventListener("click", async () => {
  const symbol = symbolInput.value.trim().toUpperCase();
  if (!symbol) {
    showError("Please enter a stock symbol.");
    return;
  }

  resetView();
  latestCloseDiv.innerHTML = "⏳ Fetching data and predicting...";
  latestCloseDiv.style.display = "block";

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
      // === Demo Button Navigation ===
document.getElementById('demoBtn').addEventListener('click', () => {
  const symbolInputVal = document.getElementById('symbolInput').value.trim().toUpperCase();
  const symbol = symbolInputVal || "AAPL";
  window.location.href = `/demo?symbol=${symbol}`;
});

    // === Latest Price ===
    latestCloseDiv.innerHTML = `Latest Closing Price of <b>${data.symbol}</b> is <b>${f(data.last_close)} INR</b>`;

    // === Metrics Cards ===
    metricsContainer.style.display = "flex";

    // Signal card
    signalCardWrapper.innerHTML = `<div class="signal-card ${data.color_class}">SIGNAL: ${data.signal}</div>`;

    // Accuracy & Risk
    accuracyCard.innerHTML = `🎯 Accuracy<br><b>${f(data.accuracy)}%</b>`;
    riskCard.innerHTML = `⚠ Risk Level<br><b>${data.risk}</b>`;

   // === Forecast Table ===
const forecastTableContainer = document.getElementById("forecastTableContainer");
const forecastSection = document.getElementById("forecastSection");

let tableHtml = `<table>
  <thead>
    <tr><th>Date</th><th>Predicted Close</th><th>Lower Bound</th><th>Upper Bound</th></tr>
  </thead>
  <tbody>`;

for (let i = 0; i < data.future_dates.length; i++) {
  tableHtml += `<tr>
    <td>${data.future_dates[i]}</td>
    <td>₹${data.forecast[i].toFixed(2)}</td>
    <td>₹${data.lower[i].toFixed(2)}</td>
    <td>₹${data.upper[i].toFixed(2)}</td>
  </tr>`;
}

tableHtml += `</tbody></table>`;
forecastTableContainer.innerHTML = tableHtml;
forecastSection.style.display = "block";


    // === Plotly Professional Candlestick Chart ===
    chartSection.style.display = "block";

    const traceCandlestick = {
      x: data.hist_dates,
      open: data.hist_open || data.hist_values.map(v => v * 0.995),
      high: data.hist_high || data.hist_values.map(v => v * 1.005),
      low: data.hist_low || data.hist_values.map(v => v * 0.995),
      close: data.hist_close || data.hist_values,
      type: "candlestick",
      name: "Historical Prices",
      increasing: { line: { color: "#00ff99" }, fillcolor: "#00ff99" },
      decreasing: { line: { color: "#ff4c4c" }, fillcolor: "#ff4c4c" },
      hoverlabel: { bgcolor: "#111827" }
    };

    // Forecast line
    const traceForecastLine = {
      x: data.future_dates,
      y: data.forecast,
      mode: "lines+markers",
      name: "Forecast",
      line: { color: "#22c55e", dash: "dot", width: 2 },
      marker: { color: "#22c55e", size: 5 }
    };

    // Confidence interval
    const traceCI = {
      x: data.future_dates.concat(data.future_dates.slice().reverse()),
      y: data.upper.concat(data.lower.slice().reverse()),
      fill: "toself",
      fillcolor: "rgba(34,197,94,0.15)",
      line: { color: "transparent" },
      hoverinfo: "skip",
      showlegend: true,
      name: "Confidence Interval"
    };

    const layout = {
      paper_bgcolor: "#0f111a",
      plot_bgcolor: "#0f111a",
      font: { color: "#e5e7eb" },
      title: { text: `${data.symbol} - Last 180 Days + 7-Day Forecast`, x: 0.5 },
      xaxis: { title: "Date", gridcolor: "#374151", rangeslider: { visible: false } },
      yaxis: { title: "Price (INR)", gridcolor: "#374151" },
      hovermode: "x unified"
    };

    Plotly.newPlot(plotlyChart, [traceCandlestick, traceForecastLine, traceCI], layout, { responsive: true });

  } catch (err) {
    showError("Error: " + err.message);
  }
});
